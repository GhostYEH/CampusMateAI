//! Text processing with Python's whitespace, line break and code point rules.

#![forbid(unsafe_code)]

fn py_isspace(c: char) -> bool {
    c.is_whitespace() || matches!(c, '\u{1c}'..='\u{1f}')
}

fn py_strip(text: &str) -> &str {
    text.trim_matches(py_isspace)
}

fn is_line_break(c: char) -> bool {
    matches!(
        c,
        '\n' | '\r' | '\u{0b}' | '\u{0c}' | '\u{1c}'
            ..='\u{1e}' | '\u{85}' | '\u{2028}' | '\u{2029}'
    )
}

fn py_splitlines(mut remaining: &str) -> impl Iterator<Item = &str> {
    std::iter::from_fn(move || {
        if remaining.is_empty() {
            return None;
        }
        let Some((end, separator)) = remaining.char_indices().find(|&(_, c)| is_line_break(c))
        else {
            return Some(std::mem::take(&mut remaining));
        };
        let (line, tail) = remaining.split_at(end);
        let width = if tail.starts_with("\r\n") {
            2
        } else {
            separator.len_utf8()
        };
        remaining = &tail[width..];
        Some(line)
    })
}

pub fn normalize_text(text: &str) -> String {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        let c = if c == '\r' {
            chars.next_if_eq(&'\n');
            '\n'
        } else {
            c
        };
        if c == '\n' {
            if !out.ends_with("\n\n") {
                out.push(c);
            }
        } else if py_isspace(c) {
            if !out.ends_with(' ') {
                out.push(' ');
            }
        } else {
            out.push(c);
        }
    }
    py_strip(&out).to_owned()
}

pub fn chunk_text(text: &str, chunk_size: i64, overlap: i64) -> Result<Vec<String>, &'static str> {
    if chunk_size <= 0 {
        return Err("chunk_size must be positive");
    }
    if overlap < 0 || overlap >= chunk_size {
        return Err("overlap must satisfy 0 <= overlap < chunk_size");
    }
    if text.is_empty() {
        return Ok(Vec::new());
    }
    let text = normalize_text(text);
    let size = usize::try_from(chunk_size).unwrap_or(usize::MAX);
    if text.len() <= size {
        return Ok(vec![text]);
    }
    let chars: Vec<char> = text.chars().collect();
    if chars.len() <= size {
        return Ok(vec![text]);
    }
    let mut chunks = Vec::new();
    let mut start = 0_usize;
    loop {
        let end = start.saturating_add(size).min(chars.len());
        chunks.push(chars[start..end].iter().collect());
        if end == chars.len() {
            break;
        }
        // Reaching this branch proves overlap < size < chars.len().
        start = end - overlap as usize;
    }
    Ok(chunks)
}

pub fn extract_title_from_markdown(text: &str) -> Option<&str> {
    py_splitlines(text).find_map(|line| py_strip(line).strip_prefix("# ").map(py_strip))
}

fn flush_section<'a>(
    title: &'a str,
    buffer: &mut Vec<&str>,
    sections: &mut Vec<(&'a str, String)>,
) {
    if !buffer.is_empty() {
        let content = buffer.join("\n");
        let content = py_strip(&content);
        if !content.is_empty() {
            sections.push((title, content.to_owned()));
        }
        buffer.clear();
    }
}

pub fn extract_sections(text: &str) -> Vec<(&str, String)> {
    let mut sections = Vec::new();
    let mut current_title = "正文";
    let mut buffer = Vec::new();

    for line in py_splitlines(text) {
        let stripped = py_strip(line);
        if stripped.starts_with('#') {
            flush_section(current_title, &mut buffer, &mut sections);
            let title = py_strip(stripped.trim_start_matches('#'));
            current_title = if title.is_empty() { "正文" } else { title };
        } else {
            buffer.push(line);
        }
    }
    flush_section(current_title, &mut buffer, &mut sections);
    if sections.is_empty() {
        sections.push(("正文", py_strip(text).to_owned()));
    }
    sections
}

/// Markdown sections plus their chunk sequence in one call.
///
/// This is exactly `extract_sections` followed by `chunk_text` per section, with
/// the repository's final blank-piece filter, but it keeps the whole document in
/// Rust and returns only `(section_title, piece)` rows ready for SQLite inserts.
pub fn chunk_markdown_sections(
    text: &str,
    chunk_size: i64,
    overlap: i64,
) -> Result<Vec<(String, String)>, &'static str> {
    if chunk_size <= 0 {
        return Err("chunk_size must be positive");
    }
    if overlap < 0 || overlap >= chunk_size {
        return Err("overlap must satisfy 0 <= overlap < chunk_size");
    }
    let mut output = Vec::new();
    for (title, content) in extract_sections(text) {
        let mut pieces = chunk_text(&content, chunk_size, overlap)?;
        if pieces.is_empty() {
            pieces.push(content);
        }
        for piece in pieces {
            if !py_strip(&piece).is_empty() {
                output.push((title.to_owned(), piece));
            }
        }
    }
    Ok(output)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_collapses_whitespace_and_newlines() {
        assert_eq!(normalize_text("\u{feff}a  b\r\n\r\n\r\nc\t"), "a b\n\nc");
        assert_eq!(normalize_text(""), "");
    }

    #[test]
    fn chunking_keeps_overlap_by_code_point() {
        let chunks = chunk_text("a中😀bc", 3, 1).expect("valid");
        assert_eq!(chunks, vec!["a中😀", "😀bc"]);
        assert!(chunk_text("abc", 0, 0).is_err());
        assert!(chunk_text("abc", 4, 4).is_err());
    }

    #[test]
    fn title_and_sections_follow_splitlines() {
        assert_eq!(extract_title_from_markdown("# 标题 \n正文"), Some("标题"));
        assert_eq!(extract_title_from_markdown("无标题"), None);
        let sections = extract_sections("## 一\r\n内容\u{2028}# 二\n\n更多");
        assert_eq!(sections, vec![("一", "内容".into()), ("二", "更多".into())]);
    }

    #[test]
    fn markdown_chunks_combine_sections_and_overlap() {
        let rows =
            chunk_markdown_sections("# 标题\n\n## 一\n\nabcdefghij\n\n## 二\n\n短内容", 4, 1)
                .expect("valid");
        assert_eq!(
            rows,
            vec![
                ("一".to_owned(), "abcd".to_owned()),
                ("一".to_owned(), "defg".to_owned()),
                ("一".to_owned(), "ghij".to_owned()),
                ("二".to_owned(), "短内容".to_owned()),
            ]
        );
        assert!(
            chunk_markdown_sections("", 400, 80)
                .expect("valid")
                .is_empty()
        );
        assert!(
            chunk_markdown_sections("# 只有标题", 400, 80).expect("valid")
                == vec![("正文".to_owned(), "# 只有标题".to_owned())]
        );
        assert!(chunk_markdown_sections("x", 0, 0).is_err());
    }
}
