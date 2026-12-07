//! Text documents: decoding with encoding detection, and atomic saving that
//! keeps the original encoding, byte order mark and line endings.

use encoding_rs::{Encoding, WINDOWS_1252};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::time::UNIX_EPOCH;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TextEncoding {
    Utf8,
    Utf8Bom,
    Utf16le,
    Utf16be,
    /// Bytes that are not valid UTF-8, read as Windows-1252 (Latin-1 superset).
    Windows1252,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LineEnding {
    Lf,
    Crlf,
}

/// A decoded document. `text` always uses "\n" line endings.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Doc {
    pub text: String,
    pub encoding: TextEncoding,
    pub line_ending: LineEnding,
    /// Modification time in milliseconds since the Unix epoch.
    pub mtime: u64,
}

pub fn decode(bytes: &[u8]) -> (String, TextEncoding) {
    if let Some(rest) = bytes.strip_prefix(b"\xEF\xBB\xBF") {
        return (String::from_utf8_lossy(rest).into_owned(), TextEncoding::Utf8Bom);
    }
    if let Some(rest) = bytes.strip_prefix(b"\xFF\xFE") {
        let units: Vec<u16> = rest.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
        return (String::from_utf16_lossy(&units), TextEncoding::Utf16le);
    }
    if let Some(rest) = bytes.strip_prefix(b"\xFE\xFF") {
        let units: Vec<u16> = rest.chunks_exact(2).map(|c| u16::from_be_bytes([c[0], c[1]])).collect();
        return (String::from_utf16_lossy(&units), TextEncoding::Utf16be);
    }
    match std::str::from_utf8(bytes) {
        Ok(s) => (s.to_owned(), TextEncoding::Utf8),
        Err(_) => {
            let (text, _, _) = WINDOWS_1252.decode(bytes);
            (text.into_owned(), TextEncoding::Windows1252)
        }
    }
}

pub fn encode(text: &str, encoding: TextEncoding) -> Result<Vec<u8>, String> {
    Ok(match encoding {
        TextEncoding::Utf8 => text.as_bytes().to_vec(),
        TextEncoding::Utf8Bom => [b"\xEF\xBB\xBF".as_slice(), text.as_bytes()].concat(),
        TextEncoding::Utf16le => {
            let mut out = vec![0xFF, 0xFE];
            out.extend(text.encode_utf16().flat_map(|u| u.to_le_bytes()));
            out
        }
        TextEncoding::Utf16be => {
            let mut out = vec![0xFE, 0xFF];
            out.extend(text.encode_utf16().flat_map(|u| u.to_be_bytes()));
            out
        }
        TextEncoding::Windows1252 => encode_single_byte(text, WINDOWS_1252)?,
    })
}

fn encode_single_byte(text: &str, enc: &'static Encoding) -> Result<Vec<u8>, String> {
    let (bytes, _, unmappable) = enc.encode(text);
    if unmappable {
        return Err(format!(
            "Le texte contient des caractères impossibles à enregistrer en {} (encodage d'origine du fichier).",
            enc.name()
        ));
    }
    Ok(bytes.into_owned())
}

/// Detects the dominant line ending and normalises the text to "\n".
pub fn normalize_eol(text: &str) -> (String, LineEnding) {
    let crlf = text.matches("\r\n").count();
    let lf = text.matches('\n').count() - crlf;
    let ending = if crlf > lf { LineEnding::Crlf } else { LineEnding::Lf };
    (text.replace("\r\n", "\n"), ending)
}

pub fn apply_eol(text: &str, ending: LineEnding) -> String {
    match ending {
        LineEnding::Lf => text.to_owned(),
        LineEnding::Crlf => text.replace("\r\n", "\n").replace('\n', "\r\n"),
    }
}

pub fn mtime_ms(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub const MAX_READ_BYTES: u64 = 32 * 1024 * 1024;

pub fn read(path: &Path) -> Result<Doc, String> {
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if meta.len() > MAX_READ_BYTES {
        return Err(format!("Fichier trop volumineux ({} octets)", meta.len()));
    }
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let (raw, encoding) = decode(&bytes);
    let (text, line_ending) = normalize_eol(&raw);
    Ok(Doc { text, encoding, line_ending, mtime: mtime_ms(path) })
}

/// Saves `text` (with "\n" endings) atomically: temporary file in the same
/// folder, then rename over the original. Keeps encoding and line endings,
/// and the original file permissions.
pub fn write(path: &Path, text: &str, encoding: TextEncoding, line_ending: LineEnding) -> Result<u64, String> {
    let bytes = encode(&apply_eol(text, line_ending), encoding)?;
    let permissions = fs::metadata(path).ok().map(|m| m.permissions());
    crate::settings::write_atomic(path, &bytes)?;
    if let Some(p) = permissions {
        let _ = fs::set_permissions(path, p);
    }
    Ok(mtime_ms(path))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn roundtrip(bytes: &[u8]) -> Vec<u8> {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("a.md");
        fs::write(&p, bytes).unwrap();
        let doc = read(&p).unwrap();
        assert!(!doc.text.contains('\r'));
        write(&p, &doc.text, doc.encoding, doc.line_ending).unwrap();
        fs::read(&p).unwrap()
    }

    #[test]
    fn preserves_encoding_and_line_endings() {
        for sample in [
            b"# Titre\nligne \xC3\xA9\n".to_vec(),
            b"\xEF\xBB\xBF# Titre\r\nligne\r\n".to_vec(),
            b"caf\xE9\r\n".to_vec(), // Windows-1252
            [&[0xFF, 0xFE][..], &"é\r\n".encode_utf16().flat_map(|u| u.to_le_bytes()).collect::<Vec<_>>()].concat(),
        ] {
            assert_eq!(roundtrip(&sample), sample);
        }
    }

    #[test]
    fn detects_encodings() {
        assert_eq!(decode(b"abc").1, TextEncoding::Utf8);
        assert_eq!(decode(b"\xEF\xBB\xBFabc"), ("abc".into(), TextEncoding::Utf8Bom));
        assert_eq!(decode(b"caf\xE9"), ("café".into(), TextEncoding::Windows1252));
    }

    #[test]
    fn refuses_unencodable_text() {
        assert!(encode("日本", TextEncoding::Windows1252).is_err());
    }

    #[test]
    fn edits_keep_crlf() {
        let (t, e) = normalize_eol("a\r\nb\r\n");
        assert_eq!(e, LineEnding::Crlf);
        assert_eq!(apply_eol(&format!("{t}c\n"), e), "a\r\nb\r\nc\r\n");
    }

    #[test]
    fn atomic_write_leaves_no_temp_file() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("a.md");
        fs::write(&p, "x").unwrap();
        write(&p, "y\n", TextEncoding::Utf8, LineEnding::Lf).unwrap();
        let names: Vec<_> = fs::read_dir(dir.path()).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(names.len(), 1);
        assert_eq!(fs::read_to_string(&p).unwrap(), "y\n");
    }
}
