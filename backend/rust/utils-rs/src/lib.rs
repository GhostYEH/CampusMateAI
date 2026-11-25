//! Python bindings for `app/utils/`: generated from the signatures in `port.rs` by rust-anything.
//! Regenerate with `rust-anything refresh` after changing them.

#![allow(clippy::too_many_arguments)]

use pyo3::prelude::*;

pub mod js;
pub mod port;
pub mod pyconv;
pub mod pynum;

#[allow(unused_imports)]
use pynum::Num;

fn error(message: String) -> PyErr {
    use pyo3::exceptions as e;
    /// `Err("Kind: text")` for a `Kind` the match below does not know: a built-in exception's name or
    /// `package.module.Class`, called with the text. None when it names no `Exception` subclass or the
    /// class cannot be made from the text alone (its constructor takes more arguments).
    fn named_error(kind: &str, text: &str) -> Option<PyErr> {
        Python::attach(|py| {
            // Each dotted part must be a Python identifier, by Python's own rules (`str.isidentifier`).
            let identifier = |part: &str| {
                pyo3::types::PyString::new(py, part)
                    .call_method0("isidentifier")
                    .and_then(|ok| ok.extract::<bool>())
                    .unwrap_or(false)
            };
            if !kind.split('.').all(identifier) {
                return None;
            }
            let (module, name) = kind.rsplit_once('.').unwrap_or(("builtins", kind));
            let class = py.import(module).ok()?.getattr(name).ok()?;
            let class = class.cast_into::<pyo3::types::PyType>().ok()?;
            if !class
                .is_subclass_of::<pyo3::exceptions::PyException>()
                .ok()?
            {
                return None;
            }
            let value = class.call1((text,)).ok()?;
            if !value.is_instance(&class).ok()? {
                return None;
            }
            Some(PyErr::from_value(value))
        })
    }
    let (kind, text) = message.split_once(": ").unwrap_or(("", message.as_str()));
    let text = text.to_string();
    match kind {
        "TypeError" => e::PyTypeError::new_err(text),
        "KeyError" => e::PyKeyError::new_err(text),
        "IndexError" => e::PyIndexError::new_err(text),
        "OverflowError" => e::PyOverflowError::new_err(text),
        "ZeroDivisionError" => e::PyZeroDivisionError::new_err(text),
        "AttributeError" => e::PyAttributeError::new_err(text),
        "RuntimeError" => e::PyRuntimeError::new_err(text),
        "NotImplementedError" => e::PyNotImplementedError::new_err(text),
        "LookupError" => e::PyLookupError::new_err(text),
        "ArithmeticError" => e::PyArithmeticError::new_err(text),
        "UnicodeError" => e::PyUnicodeError::new_err(text),
        "ValueError" => e::PyValueError::new_err(text),
        _ => named_error(kind, &text).unwrap_or_else(|| e::PyValueError::new_err(message)),
    }
}

fn normalize_text_inner(text: String) -> Result<String, String> {
    let out = port::normalize_text(text)?;
    Ok(out)
}

/// `normalize_text`.
#[pyfunction]
#[pyo3(name = "normalize_text", signature = (text))]
fn normalize_text(text: String) -> PyResult<String> {
    normalize_text_inner(text).map_err(error)
}

fn chunk_text_inner(text: String, chunk_size: i64, overlap: i64) -> Result<Vec<String>, String> {
    let out = port::chunk_text(text, chunk_size, overlap)?;
    Ok(out)
}

/// `chunk_text`.
#[pyfunction]
#[pyo3(name = "chunk_text", signature = (text, chunk_size=400, overlap=80))]
fn chunk_text(text: String, chunk_size: i64, overlap: i64) -> PyResult<Vec<String>> {
    chunk_text_inner(text, chunk_size, overlap).map_err(error)
}

fn extract_title_from_markdown_inner(text: String) -> Result<Option<String>, String> {
    let out = port::extract_title_from_markdown(text)?;
    Ok(out)
}

/// `extract_title_from_markdown`.
#[pyfunction]
#[pyo3(name = "extract_title_from_markdown", signature = (text))]
fn extract_title_from_markdown(text: String) -> PyResult<Option<String>> {
    extract_title_from_markdown_inner(text).map_err(error)
}

fn extract_sections_inner(text: String) -> Result<Vec<serde_json::Value>, String> {
    let out = port::extract_sections(text)?;
    Ok(out)
}

/// `extract_sections`.
#[pyfunction]
#[pyo3(name = "extract_sections", signature = (text))]
fn extract_sections(py: Python<'_>, text: String) -> PyResult<Py<PyAny>> {
    extract_sections_inner(text)
        .map_err(error)
        .and_then(|v| crate::pyconv::ToPy::to_py(&v, py))
}

#[pymodule]
#[pyo3(name = "_native")]
fn native_module(m: &Bound<'_, PyModule>) -> PyResult<()> {
    m.add_function(wrap_pyfunction!(normalize_text, m)?)?;
    m.add_function(wrap_pyfunction!(chunk_text, m)?)?;
    m.add_function(wrap_pyfunction!(extract_title_from_markdown, m)?)?;
    m.add_function(wrap_pyfunction!(extract_sections, m)?)?;
    Ok(())
}
