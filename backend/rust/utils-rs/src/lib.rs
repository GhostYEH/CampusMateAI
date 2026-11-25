//! PyO3 bindings for the backend's text utilities.

use pyo3::exceptions::PyValueError;
use pyo3::prelude::*;

mod port;

#[pyfunction]
fn normalize_text(text: &str) -> String {
    port::normalize_text(text)
}

#[pyfunction]
#[pyo3(signature = (text, chunk_size=400, overlap=80))]
fn chunk_text(text: &str, chunk_size: i64, overlap: i64) -> PyResult<Vec<String>> {
    port::chunk_text(text, chunk_size, overlap).map_err(PyValueError::new_err)
}

#[pyfunction]
fn extract_title_from_markdown(text: &str) -> Option<&str> {
    port::extract_title_from_markdown(text)
}

#[pyfunction]
fn extract_sections(text: &str) -> Vec<(&str, String)> {
    port::extract_sections(text)
}

#[pyfunction]
#[pyo3(signature = (text, chunk_size=400, overlap=80))]
fn chunk_markdown_sections(
    text: &str,
    chunk_size: i64,
    overlap: i64,
) -> PyResult<Vec<(String, String)>> {
    port::chunk_markdown_sections(text, chunk_size, overlap).map_err(PyValueError::new_err)
}

#[pymodule]
fn _text_native(module: &Bound<'_, PyModule>) -> PyResult<()> {
    module.add_function(wrap_pyfunction!(normalize_text, module)?)?;
    module.add_function(wrap_pyfunction!(chunk_text, module)?)?;
    module.add_function(wrap_pyfunction!(extract_title_from_markdown, module)?)?;
    module.add_function(wrap_pyfunction!(extract_sections, module)?)?;
    module.add_function(wrap_pyfunction!(chunk_markdown_sections, module)?)?;
    Ok(())
}
