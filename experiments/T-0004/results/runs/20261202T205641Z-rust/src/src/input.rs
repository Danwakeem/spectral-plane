//! Conversion of untyped JSON arguments into the core's typed inputs, and of
//! core errors into the error object. Shared by both adapters so that they
//! cannot disagree. Fields are checked in the order they are listed here.

use serde_json::{Map, Value, json};

use crate::capability::{Error, Html, Limit, Title, Version};

pub type Object = Map<String, Value>;

pub struct Publish {
    pub title: Title,
    pub html: Html,
}

pub struct Update {
    pub title: Option<Title>,
    pub html: Html,
    /// Required over MCP; over HTTP it may come from `If-Match` instead.
    pub expected_version: Option<Version>,
}

pub fn publish(args: &Object) -> Result<Publish, Error> {
    Ok(Publish {
        title: title(args)?.ok_or_else(|| Error::invalid("title is required"))?,
        html: html(args)?,
    })
}

pub fn update(args: &Object) -> Result<Update, Error> {
    Ok(Update {
        title: title(args)?,
        html: html(args)?,
        expected_version: version(args, "expected_version")?,
    })
}

pub fn id(args: &Object) -> Result<&str, Error> {
    string(args, "id")?.ok_or_else(|| Error::invalid("id is required"))
}

/// An optional integer of at least 1.
pub fn version(args: &Object, name: &str) -> Result<Option<Version>, Error> {
    args.get(name)
        .map(|v| {
            v.as_u64()
                .and_then(Version::new)
                .ok_or_else(|| Error::invalid(format!("{name} must be an integer >= 1")))
        })
        .transpose()
}

pub fn limit(args: &Object) -> Result<Option<Limit>, Error> {
    args.get("limit")
        // Anything that is not an unsigned integer is out of range.
        .map(|v| Limit::new(v.as_u64().unwrap_or(0)))
        .transpose()
}

pub fn cursor(args: &Object) -> Result<Option<&str>, Error> {
    string(args, "cursor")
}

fn string<'a>(args: &'a Object, name: &str) -> Result<Option<&'a str>, Error> {
    args.get(name)
        .map(|v| {
            v.as_str()
                .ok_or_else(|| Error::invalid(format!("{name} must be a string")))
        })
        .transpose()
}

fn title(args: &Object) -> Result<Option<Title>, Error> {
    string(args, "title")?.map(Title::new).transpose()
}

fn html(args: &Object) -> Result<Html, Error> {
    let raw = string(args, "html")?.ok_or_else(|| Error::invalid("html is required"))?;
    Html::new(raw.to_owned())
}

pub fn error_object(code: &str, message: &str, current_version: Option<u64>) -> Value {
    let mut body = json!({"error": {"code": code, "message": message}});
    if let Some(version) = current_version {
        body["error"]["current_version"] = version.into();
    }
    body
}

/// The error code, message and current version of a core error.
pub fn describe(error: &Error) -> (&'static str, String, Option<u64>) {
    match error {
        Error::InvalidRequest(m) => ("invalid_request", m.clone(), None),
        Error::TooLarge(m) => ("too_large", m.clone(), None),
        Error::NotFound => ("not_found", "not found".into(), None),
        Error::VersionConflict { current_version } => (
            "version_conflict",
            "expected version is not the latest version".into(),
            Some(*current_version),
        ),
        Error::Internal(e) => {
            eprintln!("artifacts: internal error: {e}");
            ("internal_error", "internal error".into(), None)
        }
    }
}
