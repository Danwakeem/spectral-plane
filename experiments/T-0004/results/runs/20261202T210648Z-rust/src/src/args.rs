//! Conversion of untyped JSON fields into the core's typed inputs, shared by both
//! adapters. It only checks JSON types; the rules themselves live in the core.
//! An explicit `null` is a value of the wrong type, not an omitted field.

use serde_json::{Map, Value};

use crate::core::{Error, Html, Limit, Result, Title, Version};

pub type Object = Map<String, Value>;

fn string(args: &mut Object, name: &str) -> Result<Option<String>> {
    match args.remove(name) {
        None => Ok(None),
        Some(Value::String(s)) => Ok(Some(s)),
        Some(_) => Err(Error::invalid(format!("{name} must be a string"))),
    }
}

fn integer(args: &mut Object, name: &str) -> Result<Option<u64>> {
    match args.remove(name) {
        None => Ok(None),
        Some(v) => v
            .as_u64()
            .map(Some)
            .ok_or_else(|| Error::invalid(format!("{name} must be a positive integer"))),
    }
}

pub fn required<T>(value: Option<T>, name: &str) -> Result<T> {
    value.ok_or_else(|| Error::invalid(format!("{name} is required")))
}

pub fn id(args: &mut Object) -> Result<String> {
    required(string(args, "id")?, "id")
}

pub fn title(args: &mut Object) -> Result<Option<Title>> {
    string(args, "title")?.map(|s| Title::new(&s)).transpose()
}

pub fn html(args: &mut Object) -> Result<Html> {
    Html::new(required(string(args, "html")?, "html")?)
}

pub fn version(args: &mut Object, name: &str) -> Result<Option<Version>> {
    integer(args, name)?.map(Version::new).transpose()
}

pub fn limit(args: &mut Object) -> Result<Option<Limit>> {
    integer(args, "limit")?.map(Limit::new).transpose()
}

pub fn cursor(args: &mut Object) -> Result<Option<String>> {
    string(args, "cursor")
}

/// Parses a run of ASCII digits from a URL or header. Numbers too large for
/// `u64` saturate: they are well-formed but match nothing.
pub fn decimal(text: &str) -> Option<u64> {
    (!text.is_empty() && text.bytes().all(|b| b.is_ascii_digit()))
        .then(|| text.parse().unwrap_or(u64::MAX))
}
