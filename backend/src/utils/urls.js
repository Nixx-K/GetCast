// other users' browsers will open these links

const ALLOWED_HOSTS = [
    "youtube.com",
    "youtu.be",
    "vimeo.com",
    "imgur.com",
    "drive.google.com",
    "7px.pl",
    //"imgproxy.filmmakers.eu",
    //"media.etalenta.eu",
    "etalenta.eu",
    "filmmakers.eu",

];

export const isAllowedUrl = (value) => {
    if (typeof value !== "string" || value.length > 2000) return false;

    let url;
    try {
        url = new URL(value.trim());
    } catch {
        return false;
    }

    if (url.protocol !== "https:") return false; // no http:, javascript:, data:
    if (url.username || url.password) return false;     // no https://trusted.com@evil.com =

    const host = url.hostname.toLowerCase();
    return ALLOWED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
};