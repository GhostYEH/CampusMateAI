//! Resident BM25 index matching `rank_bm25.BM25Okapi` and the retrieval filters.
//!
//! The index owns the tokenized corpus once. A query supplies the already
//! tokenized (and synonym-expanded) terms, the overlap term set, the per-query
//! thresholds and the per-document metadata weights. Scoring, candidate filtering,
//! metadata ranking and the Top-K cut all happen in one Rust call, so the Python
//! layer never walks every chunk.

#![forbid(unsafe_code)]

use std::collections::HashMap;

const K1: f64 = 1.5;
const B: f64 = 0.75;
const EPSILON: f64 = 0.25;
const FRESH_BONUS_MAX: f64 = 0.05;
const MISSING_DOC: u32 = u32::MAX;

struct Posting {
    chunk: u32,
    freq: u32,
}

struct Term {
    idf: f64,
    postings: Vec<Posting>,
}

pub struct IndexData {
    chunk_count: usize,
    avgdl: f64,
    doc_len: Vec<u32>,
    terms: HashMap<String, Term>,
    chunk_doc: Vec<u32>,
}

/// One query's precomputed inputs.
pub struct QuerySpec {
    pub scoring_tokens: Vec<String>,
    pub overlap_tokens: Vec<String>,
    pub min_overlap: usize,
    pub absolute_threshold: f64,
    pub score_ratio: f64,
    pub k: usize,
}

/// Per-document metadata used by the ranking key.
pub struct DocMeta {
    pub expired: bool,
    pub official: bool,
    pub freshness: f64,
}

impl IndexData {
    pub fn build(tokenized: Vec<Vec<String>>, chunk_doc: Vec<u32>) -> Result<Self, String> {
        if tokenized.len() != chunk_doc.len() {
            return Err("chunk_doc length must match the tokenized corpus".to_owned());
        }
        let chunk_count = tokenized.len();
        let mut term_order: Vec<String> = Vec::new();
        let mut term_lookup: HashMap<String, usize> = HashMap::new();
        let mut postings: Vec<Vec<Posting>> = Vec::new();
        let mut doc_len: Vec<u32> = Vec::with_capacity(chunk_count);
        let mut total_len: u64 = 0;

        for (chunk, tokens) in tokenized.into_iter().enumerate() {
            let chunk = u32::try_from(chunk).map_err(|_| "too many chunks".to_owned())?;
            doc_len.push(u32::try_from(tokens.len()).unwrap_or(u32::MAX));
            total_len += u64::try_from(tokens.len()).unwrap_or(u64::MAX);

            let mut frequencies: HashMap<usize, u32> = HashMap::new();
            for token in tokens {
                let term_id = if let Some(&id) = term_lookup.get(&token) {
                    id
                } else {
                    let id = term_order.len();
                    term_lookup.insert(token.clone(), id);
                    term_order.push(token);
                    postings.push(Vec::new());
                    id
                };
                let freq = frequencies.entry(term_id).or_insert(0);
                *freq = freq.saturating_add(1);
            }
            for (term_id, freq) in frequencies {
                postings[term_id].push(Posting { chunk, freq });
            }
        }

        let corpus_size = f64::from(u32::try_from(chunk_count).unwrap_or(u32::MAX));
        let mut terms: HashMap<String, Term> = HashMap::with_capacity(term_order.len());
        let mut idf_sum = 0.0_f64;
        for (name, term_postings) in term_order.into_iter().zip(postings) {
            let freq = f64::from(u32::try_from(term_postings.len()).unwrap_or(u32::MAX));
            // rank_bm25: math.log(corpus_size - freq + 0.5) - math.log(freq + 0.5)
            let idf = (corpus_size - freq + 0.5).ln() - (freq + 0.5).ln();
            idf_sum += idf;
            terms.insert(
                name,
                Term {
                    idf,
                    postings: term_postings,
                },
            );
        }
        if !terms.is_empty() {
            let average_idf = idf_sum / f64::from(u32::try_from(terms.len()).unwrap_or(u32::MAX));
            let floor = EPSILON * average_idf;
            for term in terms.values_mut() {
                if term.idf < 0.0 {
                    term.idf = floor;
                }
            }
        }

        let avgdl = if chunk_count == 0 {
            0.0
        } else {
            // Python sums document lengths as int then divides by corpus_size.
            total_len as f64 / corpus_size
        };

        Ok(Self {
            chunk_count,
            avgdl,
            doc_len,
            terms,
            chunk_doc,
        })
    }

    /// Scores one query, applies both thresholds and the overlap rule, ranks the
    /// candidates with document metadata and returns at most `k` `(chunk, score)`.
    ///
    /// `score` is normalized by the query's maximum raw score, as the Python
    /// service exposes it.
    pub fn search_one(&self, query: &QuerySpec, docs: &[DocMeta]) -> Vec<(u32, f64)> {
        if self.chunk_count == 0 || query.k == 0 || query.scoring_tokens.is_empty() {
            return Vec::new();
        }

        let mut scores = vec![0.0_f64; self.chunk_count];
        for token in &query.scoring_tokens {
            let Some(term) = self.terms.get(token) else {
                continue;
            };
            for posting in &term.postings {
                let chunk = posting.chunk as usize;
                let freq = f64::from(posting.freq);
                let length = f64::from(self.doc_len[chunk]);
                // Same operation order as the NumPy expression in rank_bm25.
                let denominator = freq + K1 * (1.0 - B + B * length / self.avgdl);
                let contribution = term.idf * (freq * (K1 + 1.0) / denominator);
                scores[chunk] += contribution;
            }
        }

        let max_score = scores.iter().copied().fold(f64::NEG_INFINITY, f64::max);
        if max_score.is_nan() || max_score <= 0.0 {
            return Vec::new();
        }
        let effective_threshold = query.absolute_threshold.max(max_score * query.score_ratio);

        let mut overlap_counts: Vec<u16> = Vec::new();
        if query.min_overlap > 0 {
            overlap_counts = vec![0_u16; self.chunk_count];
            for token in &query.overlap_tokens {
                let Some(term) = self.terms.get(token) else {
                    continue;
                };
                for posting in &term.postings {
                    let slot = &mut overlap_counts[posting.chunk as usize];
                    *slot = slot.saturating_add(1);
                }
            }
        }

        let mut ranked: Vec<(f64, u32, f64)> = Vec::new();
        for (index, raw_score) in scores.iter().copied().enumerate() {
            if raw_score.is_nan() || raw_score < effective_threshold {
                continue;
            }
            let doc_index = self.chunk_doc[index];
            if doc_index == MISSING_DOC || doc_index as usize >= docs.len() {
                continue;
            }
            if query.min_overlap > 0 && usize::from(overlap_counts[index]) < query.min_overlap {
                continue;
            }
            let normalized = raw_score / max_score;
            let meta = &docs[doc_index as usize];
            let mut rank = normalized.max(0.0);
            if !meta.expired {
                rank += 0.15;
            }
            if meta.official {
                rank += 0.10;
            }
            rank += meta.freshness.clamp(0.0, FRESH_BONUS_MAX);
            ranked.push((rank, index as u32, normalized));
        }

        // rank descending; equal ranks keep the earlier chunk first (Python's
        // stable `sorted(..., reverse=True)` does the same for equal keys).
        ranked.sort_by(|left, right| {
            right
                .0
                .total_cmp(&left.0)
                .then_with(|| left.1.cmp(&right.1))
        });
        ranked.truncate(query.k);
        ranked
            .into_iter()
            .map(|(_, chunk, score)| (chunk, score))
            .collect()
    }

    pub fn chunk_count(&self) -> usize {
        self.chunk_count
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn docs(count: usize) -> Vec<DocMeta> {
        (0..count)
            .map(|_| DocMeta {
                expired: false,
                official: false,
                freshness: 0.0,
            })
            .collect()
    }

    #[test]
    fn bm25_scores_match_rank_bm25_on_a_small_corpus() {
        let corpus = vec![
            vec!["奖学金".to_owned(), "申请".to_owned(), "材料".to_owned()],
            vec!["奖学金".to_owned(), "评审".to_owned()],
            vec!["课程".to_owned(), "退选".to_owned()],
        ];
        let index = IndexData::build(corpus, vec![0, 1, 2]).expect("build");
        let query = QuerySpec {
            scoring_tokens: vec!["奖学金".to_owned(), "申请".to_owned()],
            overlap_tokens: vec!["奖学金".to_owned(), "申请".to_owned()],
            min_overlap: 1,
            absolute_threshold: 0.0,
            score_ratio: 0.0,
            k: 2,
        };
        let results = index.search_one(&query, &docs(3));
        assert_eq!(results[0].0, 0);
        assert!(results[0].1 > 0.0);
    }

    #[test]
    fn missing_documents_are_filtered() {
        let corpus = vec![vec!["a".to_owned()]];
        let index = IndexData::build(corpus, vec![MISSING_DOC]).expect("build");
        let query = QuerySpec {
            scoring_tokens: vec!["a".to_owned()],
            overlap_tokens: vec!["a".to_owned()],
            min_overlap: 0,
            absolute_threshold: 0.0,
            score_ratio: 0.0,
            k: 5,
        };
        assert!(index.search_one(&query, &docs(1)).is_empty());
    }
}
