import test from "node:test"
import assert from "node:assert/strict"
import { humanizeError } from "../src/utils/errors.js"
import { parseUtcDate } from "../src/utils/date.js"

test("humanizeError treats 502 non-JSON proxy failure as backend unreachable", () => {
  const err = new Error("Bad Gateway")
  err.status = 502
  err.isJsonBody = false
  err.isProxyError = true
  err.isNetworkError = true

  const result = humanizeError(err)
  assert.match(result.friendly, /backend unreachable/i)
  assert.equal(result.raw, "Bad Gateway")
})

test("humanizeError keeps 500 JSON server error as server status message", () => {
  const err = new Error("Database lock timeout")
  err.status = 500
  err.isJsonBody = true

  const result = humanizeError(err)
  assert.equal(result.friendly, "The server returned an error (500)")
  assert.equal(result.raw, "Database lock timeout")
})

test("humanizeError handles raw 502 response with isJsonBody=false without explicit isProxyError flag", () => {
  const err = new Error("Request failed: 502 Bad Gateway")
  err.status = 502
  err.isJsonBody = false

  const result = humanizeError(err)
  assert.match(result.friendly, /backend unreachable/i)
})

test("parseUtcDate parses naive SQLite UTC timestamps as UTC", () => {
  const dt = parseUtcDate("2026-11-11 06:27:42.032951")
  assert.ok(dt instanceof Date)
  assert.equal(dt.toISOString(), "2026-11-11T06:27:42.032Z")
})

test("parseUtcDate preserves explicit timezone offsets", () => {
  const dt = parseUtcDate("2026-11-11T12:00:00+05:30")
  assert.equal(dt.toISOString(), "2026-11-11T06:30:00.000Z")
})
