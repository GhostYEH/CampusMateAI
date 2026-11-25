//! PyO3 bindings for the resident BM25 index.

use pyo3::exceptions::PyValueError;
use pyo3::prelude::*;
use std::sync::Arc;

mod port;

use port::{DocMeta, IndexData, QuerySpec};

#[pyclass]
struct Bm25Index {
    inner: Arc<IndexData>,
}

#[pymethods]
impl Bm25Index {
    #[new]
    fn new(tokenized: Vec<Vec<String>>, chunk_doc: Vec<u32>) -> PyResult<Self> {
        let inner = IndexData::build(tokenized, chunk_doc).map_err(PyValueError::new_err)?;
        Ok(Self {
            inner: Arc::new(inner),
        })
    }

    #[getter]
    fn chunk_count(&self) -> usize {
        self.inner.chunk_count()
    }

    #[allow(clippy::too_many_arguments)]
    fn search_batch(
        &self,
        py: Python<'_>,
        queries: Vec<Vec<String>>,
        overlap_tokens: Vec<Vec<String>>,
        min_overlaps: Vec<u32>,
        absolute_thresholds: Vec<f64>,
        score_ratio: f64,
        k: i64,
        expired: Vec<bool>,
        official: Vec<bool>,
        freshness: Vec<f64>,
    ) -> PyResult<Vec<Vec<(u32, f64)>>> {
        let count = queries.len();
        if overlap_tokens.len() != count
            || min_overlaps.len() != count
            || absolute_thresholds.len() != count
        {
            return Err(PyValueError::new_err(
                "query inputs must have the same length",
            ));
        }
        if expired.len() != official.len() || expired.len() != freshness.len() {
            return Err(PyValueError::new_err(
                "document metadata arrays must have the same length",
            ));
        }
        if k < 0 {
            return Err(PyValueError::new_err("k must not be negative"));
        }
        let k = usize::try_from(k).unwrap_or(0);
        let docs: Vec<DocMeta> = expired
            .into_iter()
            .zip(official)
            .zip(freshness)
            .map(|((expired, official), freshness)| DocMeta {
                expired,
                official,
                freshness,
            })
            .collect();
        let specs: Vec<QuerySpec> = queries
            .into_iter()
            .zip(overlap_tokens)
            .zip(min_overlaps)
            .zip(absolute_thresholds)
            .map(
                |(((scoring_tokens, overlap_tokens), min_overlap), absolute_threshold)| QuerySpec {
                    scoring_tokens,
                    overlap_tokens,
                    min_overlap: min_overlap as usize,
                    absolute_threshold,
                    score_ratio,
                    k,
                },
            )
            .collect();

        let inner = Arc::clone(&self.inner);
        // The scoring pass is pure Rust over an immutable snapshot; it must not
        // hold the GIL while it runs.
        let results = py.detach(move || {
            specs
                .iter()
                .map(|spec| inner.search_one(spec, &docs))
                .collect::<Vec<_>>()
        });
        Ok(results)
    }
}

#[pymodule]
fn _retrieval_native(module: &Bound<'_, PyModule>) -> PyResult<()> {
    module.add_class::<Bm25Index>()?;
    Ok(())
}
