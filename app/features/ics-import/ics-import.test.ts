import { expect, test } from "nsh/test"

import { icsPaths } from "./ics-import"

test("calendar drops keep the Windows drive and decode spaces", () => {
  const uris = [
    "file:///C:/Calendar/Team%20lunch.ics",
    "file:///D:/notes.txt",
    "file:///d:/Trip.ICS",
  ]
  expect(icsPaths(uris, "windows")).toEqual(["C:/Calendar/Team lunch.ics", "d:/Trip.ICS"])
})

test("calendar drops keep the leading slash on Unix", () => {
  expect(icsPaths(["file:///C:/Meeting.ics", "file:///tmp/Trip.ical"], "linux")).toEqual([
    "/C:/Meeting.ics",
    "/tmp/Trip.ical",
  ])
})
