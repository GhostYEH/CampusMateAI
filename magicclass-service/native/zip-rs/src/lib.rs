//! N-API prototype of the `.maic.zip` codec, matching `src/archive/zip.ts`.
//!
//! This is deliberately a prototype: the Node implementation stays the shipped
//! codec unless this proves both faster than native `node:zlib.crc32` and
//! byte-contract compatible on the real export path.

use std::io::{Cursor, Read, Write};

use crc32fast::Hasher;
use flate2::read::DeflateDecoder;
use flate2::write::DeflateEncoder;
use flate2::Compression;
use napi::bindgen_prelude::{Buffer, Result};
use napi::{Error, Status};
use napi_derive::napi;

const EOCD_SIGNATURE: u32 = 0x0605_4b50;
const CENTRAL_SIGNATURE: u32 = 0x0201_4b50;
const LOCAL_SIGNATURE: u32 = 0x0403_4b50;
const EOCD_MIN_BYTES: usize = 22;
const CENTRAL_MIN_BYTES: usize = 46;
const LOCAL_MIN_BYTES: usize = 30;
const MAX_COMMENT_BYTES: usize = 0xffff;
const METHOD_STORED: u16 = 0;
const METHOD_DEFLATE: u16 = 8;
const FLAG_ENCRYPTED: u16 = 0x0001;
const ZIP64_SENTINEL: u32 = 0xffff_ffff;
const ZIP64_COUNT_SENTINEL: u16 = 0xffff;
const LIMIT_ENTRIES: usize = 64;
const LIMIT_ENTRY_BYTES: usize = 4 * 1024 * 1024;
const LIMIT_TOTAL_BYTES: usize = 8 * 1024 * 1024;
const LIMIT_NAME_BYTES: usize = 255;

#[napi(object)]
pub struct ZipEntryInput {
    pub name: String,
    pub data: Buffer,
}

#[napi(object)]
pub struct ZipEntryOutput {
    pub name: String,
    pub data: Buffer,
}

fn reject(message: impl Into<String>) -> Error {
    Error::new(Status::GenericFailure, message.into())
}

fn invalid(message: impl Into<String>) -> Error {
    Error::new(Status::InvalidArg, message.into())
}

fn crc32(data: &[u8]) -> u32 {
    let mut hasher = Hasher::new();
    hasher.update(data);
    hasher.finalize()
}

fn is_safe_entry_name(name: &str) -> bool {
    if name.is_empty() || name.len() > LIMIT_NAME_BYTES {
        return false;
    }
    if name.contains('\\') || name.starts_with('/') || name.ends_with('/') {
        return false;
    }
    let bytes = name.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        return false;
    }
    if name.chars().any(|ch| (ch as u32) < 0x20 || ch == '\u{7f}') {
        return false;
    }
    name.split('/')
        .all(|segment| !segment.is_empty() && segment != "." && segment != "..")
}

fn read_u16(data: &[u8], offset: usize) -> u16 {
    u16::from_le_bytes([data[offset], data[offset + 1]])
}

fn read_u32(data: &[u8], offset: usize) -> u32 {
    u32::from_le_bytes([
        data[offset],
        data[offset + 1],
        data[offset + 2],
        data[offset + 3],
    ])
}

fn push_u16(data: &mut Vec<u8>, value: u16) {
    data.extend_from_slice(&value.to_le_bytes());
}

fn push_u32(data: &mut Vec<u8>, value: u32) {
    data.extend_from_slice(&value.to_le_bytes());
}

fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m as u32, d as u32)
}

fn dos_datetime(milliseconds: f64) -> Result<(u16, u16)> {
    if !milliseconds.is_finite() {
        return Err(reject(
            "archive timestamp is outside the representable range",
        ));
    }
    let total_seconds = (milliseconds / 1000.0).floor() as i64;
    let days = total_seconds.div_euclid(86_400);
    let seconds_of_day = total_seconds.rem_euclid(86_400);
    let (year, month, day) = civil_from_days(days);
    if !(1980..=2107).contains(&year) {
        return Err(reject(
            "archive timestamp is outside the representable range",
        ));
    }
    let hour = seconds_of_day / 3600;
    let minute = (seconds_of_day % 3600) / 60;
    let second = seconds_of_day % 60;
    Ok((
        ((hour as u16) << 11) | ((minute as u16) << 5) | ((second as u16) >> 1),
        (((year - 1980) as u16) << 9) | ((month as u16) << 5) | day as u16,
    ))
}

fn deflate(data: &[u8]) -> Result<Vec<u8>> {
    let mut encoder = DeflateEncoder::new(Vec::new(), Compression::new(9));
    encoder
        .write_all(data)
        .and_then(|_| encoder.finish())
        .map_err(|error| reject(format!("entry failed to deflate: {error}")))
}

#[napi]
pub fn write_zip(entries: Vec<ZipEntryInput>, modified_at_ms: f64) -> Result<Buffer> {
    if entries.len() > LIMIT_ENTRIES {
        return Err(reject(format!(
            "archive holds more than {LIMIT_ENTRIES} entries"
        )));
    }
    let (stamp_time, stamp_date) = dos_datetime(modified_at_ms)?;
    let mut seen = std::collections::HashSet::new();
    let mut output = Vec::new();
    let mut centrals = Vec::new();

    for entry in entries {
        if !is_safe_entry_name(&entry.name) {
            return Err(reject(format!("entry name is not safe: {}", entry.name)));
        }
        if !seen.insert(entry.name.clone()) {
            return Err(reject(format!("duplicate entry name: {}", entry.name)));
        }
        let name_bytes = entry.name.as_bytes();
        let data = entry.data.as_ref();
        let checksum = crc32(data);
        let compressed = deflate(data)?;
        let use_stored = compressed.len() >= data.len();
        let payload = if use_stored {
            data
        } else {
            compressed.as_slice()
        };
        let method = if use_stored {
            METHOD_STORED
        } else {
            METHOD_DEFLATE
        };

        let local_offset = output.len() as u32;
        push_u32(&mut output, LOCAL_SIGNATURE);
        push_u16(&mut output, 20);
        push_u16(&mut output, 0);
        push_u16(&mut output, method);
        push_u16(&mut output, stamp_time);
        push_u16(&mut output, stamp_date);
        push_u32(&mut output, checksum);
        push_u32(&mut output, payload.len() as u32);
        push_u32(&mut output, data.len() as u32);
        push_u16(&mut output, name_bytes.len() as u16);
        push_u16(&mut output, 0);
        output.extend_from_slice(name_bytes);
        output.extend_from_slice(payload);

        push_u32(&mut centrals, CENTRAL_SIGNATURE);
        push_u16(&mut centrals, (3 << 8) | 20);
        push_u16(&mut centrals, 20);
        push_u16(&mut centrals, 0);
        push_u16(&mut centrals, method);
        push_u16(&mut centrals, stamp_time);
        push_u16(&mut centrals, stamp_date);
        push_u32(&mut centrals, checksum);
        push_u32(&mut centrals, payload.len() as u32);
        push_u32(&mut centrals, data.len() as u32);
        push_u16(&mut centrals, name_bytes.len() as u16);
        push_u16(&mut centrals, 0);
        push_u16(&mut centrals, 0);
        push_u16(&mut centrals, 0);
        push_u16(&mut centrals, 0);
        push_u32(&mut centrals, (0o100644u32) << 16);
        push_u32(&mut centrals, local_offset);
        centrals.extend_from_slice(name_bytes);
    }

    let central_offset = output.len() as u32;
    let central_size = centrals.len() as u32;
    output.extend_from_slice(&centrals);
    push_u32(&mut output, EOCD_SIGNATURE);
    push_u16(&mut output, 0);
    push_u16(&mut output, 0);
    push_u16(&mut output, seen.len() as u16);
    push_u16(&mut output, seen.len() as u16);
    push_u32(&mut output, central_size);
    push_u32(&mut output, central_offset);
    push_u16(&mut output, 0);
    Ok(Buffer::from(output))
}

fn find_eocd(archive: &[u8]) -> Result<usize> {
    if archive.len() < EOCD_MIN_BYTES {
        return Err(invalid("archive is too small to be a zip"));
    }
    let lowest = archive
        .len()
        .saturating_sub(EOCD_MIN_BYTES + MAX_COMMENT_BYTES);
    for cursor in (lowest..=archive.len() - EOCD_MIN_BYTES).rev() {
        if read_u32(archive, cursor) != EOCD_SIGNATURE {
            continue;
        }
        let comment_length = read_u16(archive, cursor + 20) as usize;
        if cursor + EOCD_MIN_BYTES + comment_length == archive.len() {
            return Ok(cursor);
        }
    }
    Err(invalid("archive has no end-of-central-directory record"))
}

#[napi]
pub fn read_zip(archive: Buffer) -> Result<Vec<ZipEntryOutput>> {
    let archive = archive.as_ref();
    let eocd = find_eocd(archive)?;
    let total_entries = read_u16(archive, eocd + 10);
    let central_size = read_u32(archive, eocd + 12);
    let central_offset = read_u32(archive, eocd + 16);

    if total_entries == ZIP64_COUNT_SENTINEL
        || central_size == ZIP64_SENTINEL
        || central_offset == ZIP64_SENTINEL
    {
        return Err(reject("zip64 archives are not supported"));
    }
    if total_entries as usize > LIMIT_ENTRIES {
        return Err(reject(format!(
            "archive holds more than {LIMIT_ENTRIES} entries"
        )));
    }
    if central_offset as usize + central_size as usize > archive.len() {
        return Err(invalid("central directory points outside the archive"));
    }

    let mut entries = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let mut total_bytes: usize = 0;
    let mut cursor = central_offset as usize;

    for _ in 0..total_entries {
        if cursor + CENTRAL_MIN_BYTES > archive.len() {
            return Err(invalid("central directory is truncated"));
        }
        if read_u32(archive, cursor) != CENTRAL_SIGNATURE {
            return Err(invalid("central directory entry is malformed"));
        }
        let made_by = read_u16(archive, cursor + 4);
        let flags = read_u16(archive, cursor + 8);
        let method = read_u16(archive, cursor + 10);
        let declared_crc = read_u32(archive, cursor + 16);
        let compressed_u32 = read_u32(archive, cursor + 20);
        let uncompressed_u32 = read_u32(archive, cursor + 24);
        let compressed_size = compressed_u32 as usize;
        let uncompressed_size = uncompressed_u32 as usize;
        let name_length = read_u16(archive, cursor + 28) as usize;
        let extra_length = read_u16(archive, cursor + 30) as usize;
        let comment_length = read_u16(archive, cursor + 32) as usize;
        let external_attributes = read_u32(archive, cursor + 38);
        let local_offset = read_u32(archive, cursor + 42) as usize;
        let name_start = cursor + CENTRAL_MIN_BYTES;
        let name_end = name_start + name_length;
        if name_end > archive.len() {
            return Err(invalid("central directory entry name is truncated"));
        }
        let name = String::from_utf8_lossy(&archive[name_start..name_end]).into_owned();
        cursor = name_end + extra_length + comment_length;

        if flags & FLAG_ENCRYPTED != 0 {
            return Err(reject(format!("entry is encrypted: {name}")));
        }
        if compressed_u32 == ZIP64_SENTINEL || uncompressed_u32 == ZIP64_SENTINEL {
            return Err(reject(format!("entry uses zip64 sizes: {name}")));
        }
        if method != METHOD_STORED && method != METHOD_DEFLATE {
            return Err(reject(format!(
                "entry uses an unsupported compression method ({method}): {name}"
            )));
        }
        if !is_safe_entry_name(&name) {
            return Err(reject(format!("entry name is not safe: {name}")));
        }
        if !seen.insert(name.clone()) {
            return Err(reject(format!("duplicate entry name: {name}")));
        }
        if made_by >> 8 == 3 {
            let file_type = (external_attributes >> 16) & 0xf000;
            if file_type == 0xa000 {
                return Err(reject(format!("entry is a symbolic link: {name}")));
            }
        }
        if uncompressed_size > LIMIT_ENTRY_BYTES {
            return Err(reject(format!(
                "entry exceeds {LIMIT_ENTRY_BYTES} bytes: {name}"
            )));
        }
        total_bytes += uncompressed_size;
        if total_bytes > LIMIT_TOTAL_BYTES {
            return Err(reject(format!(
                "archive inflates beyond {LIMIT_TOTAL_BYTES} bytes"
            )));
        }

        if local_offset + LOCAL_MIN_BYTES > archive.len() {
            return Err(invalid("local header points outside the archive"));
        }
        if read_u32(archive, local_offset) != LOCAL_SIGNATURE {
            return Err(invalid("local header is malformed"));
        }
        let local_name_length = read_u16(archive, local_offset + 26) as usize;
        let local_extra_length = read_u16(archive, local_offset + 28) as usize;
        let data_start = local_offset + LOCAL_MIN_BYTES + local_name_length + local_extra_length;
        let data_end = data_start + compressed_size;
        if data_end > archive.len() {
            return Err(invalid("entry data is truncated"));
        }
        let raw = &archive[data_start..data_end];
        let data = if method == METHOD_STORED {
            raw.to_vec()
        } else {
            let mut decoder = DeflateDecoder::new(Cursor::new(raw));
            let mut inflated = Vec::new();
            decoder
                .read_to_end(&mut inflated)
                .map_err(|_| reject(format!("entry failed to inflate: {name}")))?;
            inflated
        };
        if data.len() != uncompressed_size {
            return Err(reject(format!(
                "entry size does not match its directory record: {name}"
            )));
        }
        if crc32(&data) != declared_crc {
            return Err(reject(format!("entry failed its integrity check: {name}")));
        }
        entries.push(ZipEntryOutput {
            name,
            data: Buffer::from(data),
        });
    }

    Ok(entries)
}
