//! The Rust port of `app/utils/`.
//!
//! Ports the pure functions of `app/utils/text_utils.py`; `rust-anything diff` checks behavior
//! against what the Python source recorded. `tokenize_zh` stays in Python: jieba-rs does not
//! tokenize punctuation and ASCII runs exactly like Python's jieba (52 of 1,137 recorded cases
//! differed on the full unit), so the tokenizer is not provably equivalent.

#![forbid(unsafe_code)]

use serde_json::{Value, json};

/// Python's `str.isspace` — Unicode whitespace plus the C0 information separators
/// (U+001C..=U+001F), which `char::is_whitespace` leaves out.
fn py_isspace(c: char) -> bool {
    c.is_whitespace() || matches!(c, '\u{1c}'..='\u{1f}')
}

fn py_strip(text: &str) -> &str {
    text.trim_matches(py_isspace)
}

/// Python's `str.splitlines`: breaks on \n, \r, \r\n, \v, \f, U+001C..=U+001E, U+0085,
/// U+2028 and U+2029, and drops the trailing empty line a final break would create.
fn py_splitlines(text: &str) -> Vec<String> {
    let mut lines = Vec::new();
    let mut current = String::new();
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        let is_break = matches!(
            c,
            '\n' | '\r'
                | '\u{0b}'
                | '\u{0c}'
                | '\u{1c}'
                | '\u{1d}'
                | '\u{1e}'
                | '\u{85}'
                | '\u{2028}'
                | '\u{2029}'
        );
        if is_break {
            if c == '\r' && chars.peek() == Some(&'\n') {
                chars.next();
            }
            lines.push(std::mem::take(&mut current));
        } else {
            current.push(c);
        }
    }
    if !current.is_empty() {
        lines.push(current);
    }
    lines
}

/// Port of `normalize_text` (`app/utils/text_utils.py:39`).
pub fn normalize_text(text: String) -> Result<String, String> {
    if text.is_empty() {
        return Ok(String::new());
    }
    let text = match text.strip_prefix('\u{feff}') {
        Some(rest) => rest,
        None => &text,
    };

    // `re.sub(r"[^\S\n]+", " ", ...)` after CRLF/CR become LF.
    let mut normalized = String::with_capacity(text.len());
    let mut in_space = false;
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        let c = if c == '\r' {
            if chars.peek() == Some(&'\n') {
                chars.next();
            }
            '\n'
        } else {
            c
        };
        if c != '\n' && py_isspace(c) {
            if !in_space {
                normalized.push(' ');
                in_space = true;
            }
        } else {
            in_space = false;
            normalized.push(c);
        }
    }

    // `re.sub(r"\n{3,}", "\n\n", ...)`.
    let mut out = String::with_capacity(normalized.len());
    let mut newlines = 0_usize;
    for c in normalized.chars() {
        if c == '\n' {
            newlines += 1;
            if newlines <= 2 {
                out.push('\n');
            }
        } else {
            newlines = 0;
            out.push(c);
        }
    }
    Ok(py_strip(&out).to_string())
}

/// Port of `chunk_text` (`app/utils/text_utils.py:60`).
pub fn chunk_text(text: String, chunk_size: i64, overlap: i64) -> Result<Vec<String>, String> {
    if chunk_size <= 0 {
        return Err("ValueError: chunk_size must be positive".to_string());
    }
    if overlap < 0 || overlap >= chunk_size {
        return Err("ValueError: overlap must satisfy 0 <= overlap < chunk_size".to_string());
    }
    if text.is_empty() {
        return Ok(Vec::new());
    }
    let text = normalize_text(text)?;
    let chars: Vec<char> = text.chars().collect();
    let size = chunk_size as usize;
    if chars.len() <= size {
        return Ok(vec![text]);
    }
    let mut chunks = Vec::new();
    let mut start = 0_usize;
    loop {
        let end = (start + size).min(chars.len());
        chunks.push(chars[start..end].iter().collect());
        if end >= chars.len() {
            break;
        }
        start = end - overlap as usize;
    }
    Ok(chunks)
}

/// Port of `extract_title_from_markdown` (`app/utils/text_utils.py:92`).
pub fn extract_title_from_markdown(text: String) -> Result<Option<String>, String> {
    for line in py_splitlines(&text) {
        let stripped = py_strip(&line);
        if let Some(rest) = stripped.strip_prefix("# ") {
            return Ok(Some(py_strip(rest).to_string()));
        }
    }
    Ok(None)
}

fn flush_section(title: &str, buffer: &mut Vec<String>, sections: &mut Vec<(String, String)>) {
    if buffer.is_empty() {
        return;
    }
    let content = py_strip(&buffer.join("\n")).to_string();
    if !content.is_empty() {
        sections.push((title.to_string(), content));
    }
    buffer.clear();
}

/// Port of `extract_sections` (`app/utils/text_utils.py:101`).
pub fn extract_sections(text: String) -> Result<Vec<Value>, String> {
    let mut sections: Vec<(String, String)> = Vec::new();
    let mut current_title = String::from("正文");
    let mut buffer: Vec<String> = Vec::new();

    for line in py_splitlines(&text) {
        let stripped = py_strip(&line);
        if stripped.starts_with('#') {
            flush_section(&current_title, &mut buffer, &mut sections);
            let title = py_strip(stripped.trim_start_matches('#')).to_string();
            current_title = if title.is_empty() {
                String::from("正文")
            } else {
                title
            };
        } else {
            buffer.push(line);
        }
    }
    flush_section(&current_title, &mut buffer, &mut sections);

    if sections.is_empty() {
        sections.push((String::from("正文"), py_strip(&text).to_string()));
    }

    Ok(sections
        .into_iter()
        .map(|(title, content)| json!({"$tuple": [title, content]}))
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_collapses_whitespace_and_newlines() {
        assert_eq!(
            normalize_text("\u{feff}a  b\r\n\r\n\r\nc\t".to_string()).expect("valid"),
            "a b\n\nc"
        );
        assert_eq!(normalize_text(String::new()).expect("valid"), "");
    }

    #[test]
    fn chunking_keeps_overlap() {
        let chunks = chunk_text("abcdefghij".to_string(), 4, 2).expect("valid");
        assert_eq!(chunks, vec!["abcd", "cdef", "efgh", "ghij"]);
        assert!(chunk_text("abc".to_string(), 0, 0).is_err());
        assert!(chunk_text("abc".to_string(), 4, 4).is_err());
    }

    #[test]
    fn title_and_sections_follow_splitlines() {
        assert_eq!(
            extract_title_from_markdown("# 标题 \n正文".to_string()).expect("valid"),
            Some("标题".to_string())
        );
        assert_eq!(
            extract_title_from_markdown("无标题".to_string()).expect("valid"),
            None
        );

        let sections = extract_sections("## 一\n内容\n# 二\n\n更多".to_string()).expect("valid");
        assert_eq!(
            sections,
            vec![
                json!({"$tuple": ["一", "内容"]}),
                json!({"$tuple": ["二", "更多"]})
            ]
        );
    }
}
