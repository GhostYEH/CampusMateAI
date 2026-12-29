// Only the classroom routes may resume after the web login. Never replay query credentials.
export function classroomDestination(path) {
  if (typeof path !== "string") return "/home";
  if (path === "/classroom/world" || path === "/classroom/world/") return "/classroom/world";
  const match = /^\/(?:courses\/([^/?#\\]+)\/)?classroom(\/live)?\/?$/.exec(path);
  if (!match) return "/home";
  const suffix = match[2] ? "/live" : "";
  if (!match[1]) return "/classroom" + suffix;
  try {
    const course = decodeURIComponent(match[1]);
    if (course !== "." && course !== ".." && course.trim()) {
      return "/courses/" + encodeURIComponent(course) + "/classroom" + suffix;
    }
  } catch { /* malformed deep link */ }
  return "/home";
}

function loopback(host) {
  return ["127.0.0.1", "localhost", "[::1]"].includes(host);
}

// A phone visiting the public site does not have the desktop broker on its loopback address.
export function classroomService(configured, port, page) {
  const local = loopback(page.hostname);
  const value = configured || (local ? "http://127.0.0.1:" + port : "");
  if (!value) return "";
  try {
    const service = new URL(value);
    if (service.username || service.password || service.search || service.hash) return "";
    if (loopback(service.hostname) && !local) return "";
    if (service.protocol !== "https:" &&
        !(service.protocol === "http:" && local && loopback(service.hostname))) return "";
    return service.href.replace(/\/+$/, "");
  } catch { return ""; }
}
