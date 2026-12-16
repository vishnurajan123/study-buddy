// The student's time zone as an IANA name, e.g. "Asia/Kolkata". The server needs it to know when
// the student's day starts and ends (Phase 6: "due today", new cards per day, streaks).
//
// Only meaningful in the browser: on the Next server it would be the server's zone. Call it where
// browser code runs, such as inside a query function (those never run during the server render).
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
