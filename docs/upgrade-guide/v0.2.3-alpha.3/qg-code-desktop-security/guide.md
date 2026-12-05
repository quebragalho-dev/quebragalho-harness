---
kind: upgrade-guide
description: QG Code Desktop no longer runs scripts in HTML previews, opens non-Web links externally, or exposes DevTools in packaged builds.
---

# QG Code Desktop security restrictions

English | [中文](guide.zh.md)

## Change

QG Code Desktop previews HTML as static content, even with Coding Tools enabled. It opens only HTTP and HTTPS URLs without embedded credentials in the system browser, accepts HTTP downloads only on loopback, and disables DevTools in packaged builds.

## Migration

1. To test scripts in a local HTML document, serve it from a development server on your computer, then open its URL in a browser. Use the Desktop preview to inspect its static content.
2. Serve downloadable files over HTTPS for non-loopback addresses and remove embedded credentials from links. Try saving the file again from its HTTPS URL.
3. To debug the Desktop renderer, launch a development build and open Developer tools from the application menu.
