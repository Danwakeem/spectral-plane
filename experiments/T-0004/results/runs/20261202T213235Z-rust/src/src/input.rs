//! Conversion of JSON object members into capability inputs, shared by both
//! adapters. An explicit `null` counts as a wrong type, not as absent.

use serde_json::{Map, Value};

use crate::capability::Input;

pub fn string(object: &mut Map<String, Value>, key: &str) -> Input<String> {
    match object.remove(key) {
        None => Input::Absent,
        Some(Value::String(s)) => Input::Given(s),
        Some(_) => Input::Invalid,
    }
}

/// Only non-negative JSON integer literals are accepted (not `1.0` or `"1"`).
pub fn integer(object: &mut Map<String, Value>, key: &str) -> Input<u64> {
    match object.remove(key) {
        None => Input::Absent,
        Some(v) => v.as_u64().map_or(Input::Invalid, Input::Given),
    }
}
