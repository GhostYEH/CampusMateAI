//! PyO3 bindings for the ASR pre-processing kernel.

use pyo3::exceptions::PyValueError;
use pyo3::prelude::*;

mod port;

#[pyfunction]
fn pcm16le_to_f64(data: Vec<u8>) -> PyResult<Vec<f64>> {
    port::pcm16le_to_f64(&data).map_err(PyValueError::new_err)
}

#[pyfunction]
fn resample(py: Python<'_>, samples: Vec<f64>, source_rate: u32, target_rate: u32) -> Vec<f64> {
    py.detach(move || port::resample(&samples, source_rate, target_rate))
}

#[pyfunction]
#[pyo3(signature = (samples, target_rms=0.02, max_gain=100.0, peak_limit=0.95))]
fn bounded_analysis_gain(
    py: Python<'_>,
    samples: Vec<f64>,
    target_rms: f64,
    max_gain: f64,
    peak_limit: f64,
) -> Option<(Vec<f64>, f64)> {
    py.detach(move || port::bounded_analysis_gain(&samples, target_rms, max_gain, peak_limit))
}

#[pyfunction]
fn rms(py: Python<'_>, samples: Vec<f64>) -> f64 {
    py.detach(move || port::rms(&samples))
}

#[pyfunction]
fn peak(py: Python<'_>, samples: Vec<f64>) -> f64 {
    py.detach(move || port::peak(&samples))
}

#[pyfunction]
#[pyo3(signature = (samples, sample_rate, frame_ms=30))]
fn frame_rms(py: Python<'_>, samples: Vec<f64>, sample_rate: u32, frame_ms: u32) -> Vec<f64> {
    py.detach(move || port::frame_rms(&samples, sample_rate, frame_ms))
}

#[pyfunction]
#[pyo3(signature = (samples, sample_rate, frame_ms=30))]
fn crest_factor(py: Python<'_>, samples: Vec<f64>, sample_rate: u32, frame_ms: u32) -> Option<f64> {
    py.detach(move || port::crest_factor(&samples, sample_rate, frame_ms))
}

#[pyfunction]
fn has_speech_content(
    py: Python<'_>,
    samples: Vec<f64>,
    sample_rate: u32,
    min_rms: f64,
    min_crest: f64,
    min_dynamic_seconds: f64,
) -> bool {
    py.detach(move || {
        port::has_speech_content(
            &samples,
            sample_rate,
            min_rms,
            min_crest,
            min_dynamic_seconds,
        )
    })
}

#[pymodule]
fn _asr_native(module: &Bound<'_, PyModule>) -> PyResult<()> {
    module.add_function(wrap_pyfunction!(pcm16le_to_f64, module)?)?;
    module.add_function(wrap_pyfunction!(resample, module)?)?;
    module.add_function(wrap_pyfunction!(bounded_analysis_gain, module)?)?;
    module.add_function(wrap_pyfunction!(rms, module)?)?;
    module.add_function(wrap_pyfunction!(peak, module)?)?;
    module.add_function(wrap_pyfunction!(frame_rms, module)?)?;
    module.add_function(wrap_pyfunction!(crest_factor, module)?)?;
    module.add_function(wrap_pyfunction!(has_speech_content, module)?)?;
    Ok(())
}
