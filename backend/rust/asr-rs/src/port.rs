//! PCM16LE decoding, VAD-analysis resampling and level metrics.
//!
//! The Python service keeps WAV header validation (`wave`) and the sherpa
//! recognizer; this module owns the full-buffer numeric work so the request path
//! no longer loops over individual samples in Python.

#![forbid(unsafe_code)]

/// Decode little-endian signed 16-bit PCM into `-1.0..1.0` floats.
///
/// The divisor is 32768, matching `sherpa-onnx` and the original `array('h')`
/// implementation.
pub fn pcm16le_to_f64(data: &[u8]) -> Result<Vec<f64>, String> {
    if !data.len().is_multiple_of(2) {
        return Err("PCM16LE data length must be even".to_owned());
    }
    let mut samples = Vec::with_capacity(data.len() / 2);
    let (pairs, _) = data.as_chunks::<2>();
    for pair in pairs {
        let value = i16::from_le_bytes(*pair);
        samples.push(f64::from(value) / 32768.0);
    }
    Ok(samples)
}

/// Kaiser-windowed low-pass filter followed by linear interpolation.
///
/// Mirrors the NumPy path used for VAD and enhancement analysis: edge-padded
/// convolution when downsampling, endpoint clamping and linear interpolation.
pub fn resample(samples: &[f64], source_rate: u32, target_rate: u32) -> Vec<f64> {
    if source_rate == target_rate || samples.is_empty() || source_rate == 0 || target_rate == 0 {
        return samples.to_vec();
    }
    let mut audio = samples.to_vec();
    if source_rate > target_rate {
        let cutoff = 0.45 * f64::from(target_rate) / f64::from(source_rate);
        let half = 8_usize.max((4.0 / cutoff).ceil() as usize);
        let offsets: Vec<f64> = (-(half as i64)..=(half as i64))
            .map(|value| value as f64)
            .collect();
        let mut kernel: Vec<f64> = offsets
            .iter()
            .map(|offset| {
                let argument = 2.0 * cutoff * *offset;
                2.0 * cutoff * sinc(argument) * kaiser(offsets.len(), 8.0, *offset)
            })
            .collect();
        let sum: f64 = kernel.iter().sum();
        for value in &mut kernel {
            *value /= sum;
        }
        let mut padded = Vec::with_capacity(audio.len() + 2 * half);
        padded.extend(std::iter::repeat_n(audio[0], half));
        padded.extend(audio.iter().copied());
        padded.extend(std::iter::repeat_n(*audio.last().expect("non-empty"), half));
        let mut filtered = Vec::with_capacity(audio.len());
        for index in 0..audio.len() {
            let mut value = 0.0;
            for (offset, weight) in kernel.iter().enumerate() {
                value += padded[index + offset] * weight;
            }
            filtered.push(value);
        }
        audio = filtered;
    }

    let target_length = 1_usize.max(round_ties_even(
        audio.len() as f64 * f64::from(target_rate) / f64::from(source_rate),
    ));
    if target_length == 1 {
        return vec![audio[0]];
    }
    let step = f64::from(source_rate) / f64::from(target_rate);
    let last = audio.len() - 1;
    let mut output = Vec::with_capacity(target_length);
    for index in 0..target_length {
        let position = (index as f64 * step).min(last as f64);
        let base = position.floor() as usize;
        if base >= last {
            output.push(audio[last]);
            continue;
        }
        let fraction = position - base as f64;
        // np.interp's slope form: slope * (x - xp[i]) + fp[i].
        output.push((audio[base + 1] - audio[base]) * fraction + audio[base]);
    }
    output
}

fn sinc(value: f64) -> f64 {
    if value == 0.0 {
        1.0
    } else {
        let angle = std::f64::consts::PI * value;
        angle.sin() / angle
    }
}

/// `np.kaiser(m, beta)` using the same modified-Bessel series as NumPy.
fn kaiser(length: usize, beta: f64, offset: f64) -> f64 {
    if length <= 1 {
        return 1.0;
    }
    let ratio = 2.0 * (offset + (length as f64 - 1.0) / 2.0) / (length as f64 - 1.0) - 1.0;
    let factor = beta * (1.0 - ratio * ratio).max(0.0).sqrt();
    bessel_i0(factor) / bessel_i0(beta)
}

/// Modified Bessel function I0 (Numerical Recipes polynomial, |error| < 1e-8).
fn bessel_i0(value: f64) -> f64 {
    let absolute = value.abs();
    if absolute < 3.75 {
        let y = (value / 3.75) * (value / 3.75);
        1.0 + y
            * (3.515_622_9
                + y * (3.089_942_4
                    + y * (1.206_749_2 + y * (0.265_973_2 + y * (0.036_076_8 + y * 0.004_581_3)))))
    } else {
        let y = 3.75 / absolute;
        (absolute.exp() / absolute.sqrt())
            * (0.398_942_28
                + y * (0.013_285_92
                    + y * (0.002_253_19
                        + y * (-0.001_575_65
                            + y * (0.009_162_81
                                + y * (-0.020_577_06
                                    + y * (0.026_355_37
                                        + y * (-0.016_476_33 + y * 0.003_923_77))))))))
    }
}

/// Python `round` (half to even) before converting to an integer length.
fn round_ties_even(value: f64) -> usize {
    let rounded = value.round_ties_even();
    if rounded <= 0.0 {
        0
    } else {
        usize::try_from(rounded as u64).unwrap_or(usize::MAX)
    }
}

/// Root-mean-square energy with the original left-to-right summation order.
pub fn rms(samples: &[f64]) -> f64 {
    if samples.is_empty() {
        return 0.0;
    }
    let mut total = 0.0;
    for value in samples {
        total += value * value;
    }
    (total / samples.len() as f64).sqrt()
}

pub fn peak(samples: &[f64]) -> f64 {
    let mut value = 0.0_f64;
    for sample in samples {
        let magnitude = sample.abs();
        if magnitude > value {
            value = magnitude;
        }
    }
    value
}

/// Bounded analysis-only gain. `None` means "gain is 1; keep the original list".
pub fn bounded_analysis_gain(
    samples: &[f64],
    target_rms: f64,
    max_gain: f64,
    peak_limit: f64,
) -> Option<(Vec<f64>, f64)> {
    if samples.is_empty() {
        return None;
    }
    let mut total = 0.0;
    let mut top = 0.0;
    for value in samples {
        total += value * value;
        let magnitude = value.abs();
        if magnitude > top {
            top = magnitude;
        }
    }
    if total <= 0.0 || top <= 0.0 {
        return None;
    }
    let gain = max_gain
        .min(target_rms / (total / samples.len() as f64).sqrt())
        .min(peak_limit / top);
    if gain <= 1.0 {
        return None;
    }
    Some((samples.iter().map(|value| value * gain).collect(), gain))
}

pub fn frame_rms(samples: &[f64], sample_rate: u32, frame_ms: u32) -> Vec<f64> {
    let frame_length = 1_usize.max((u64::from(sample_rate) * u64::from(frame_ms) / 1000) as usize);
    if samples.len() < frame_length {
        return Vec::new();
    }
    samples.chunks_exact(frame_length).map(rms).collect()
}

pub fn crest_factor(samples: &[f64], sample_rate: u32, frame_ms: u32) -> Option<f64> {
    let overall = rms(samples);
    if overall <= 0.0 {
        return None;
    }
    let frames = frame_rms(samples, sample_rate, frame_ms);
    if frames.len() < 2 {
        return None;
    }
    let maximum = frames.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    Some(maximum / overall)
}

pub fn has_speech_content(
    samples: &[f64],
    sample_rate: u32,
    min_rms: f64,
    min_crest: f64,
    min_dynamic_seconds: f64,
) -> bool {
    let energy = rms(samples);
    if energy <= 0.0 || energy < min_rms {
        return false;
    }
    if (samples.len() as f64) < f64::from(sample_rate) * min_dynamic_seconds {
        return true;
    }
    match crest_factor(samples, sample_rate, 30) {
        None => true,
        Some(crest) => crest >= min_crest,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_pcm16le_edges() {
        let data = [0x00, 0x00, 0x00, 0x80, 0xff, 0x7f];
        let samples = pcm16le_to_f64(&data).expect("even");
        assert_eq!(samples, vec![0.0, -1.0, 32767.0 / 32768.0]);
        assert!(pcm16le_to_f64(&[0]).is_err());
    }

    #[test]
    fn resamples_down_and_up() {
        let down = resample(&[0.5; 4800], 48_000, 16_000);
        assert_eq!(down.len(), 1600);
        assert!(rms(&down) > 0.48);
        let up = resample(&[0.5; 800], 8_000, 16_000);
        assert_eq!(up.len(), 1600);
        let single = resample(&[0.5], 48_000, 16_000);
        assert_eq!(single.len(), 1);
        assert!((single[0] - 0.5).abs() < 1e-12);
        assert!(resample(&[], 48_000, 16_000).is_empty());
    }

    #[test]
    fn gain_is_bounded_and_keeps_silence() {
        let quiet = vec![0.001, -0.001];
        let (boosted, gain) = bounded_analysis_gain(&quiet, 0.02, 100.0, 0.95).expect("gain");
        assert!((gain - 20.0).abs() < 1e-12);
        assert!((peak(&boosted) - 0.02).abs() < 1e-12);
        assert!(bounded_analysis_gain(&[0.5, -0.5], 0.02, 100.0, 0.95).is_none());
        assert!(bounded_analysis_gain(&[0.0], 0.02, 100.0, 0.95).is_none());
    }
}
