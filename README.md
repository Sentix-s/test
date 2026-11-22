# Longevity — Aesthetic & Anti-Aging Clinic

Static website (no build step). Deploy the whole folder as-is (e.g. Cloudflare Workers / Pages static assets).

```
index.html        page markup
css/style.css     styles and animations
js/i18n.js        interface texts (EN / RU / HY)
js/content.js     detailed service, technology and program descriptions (EN / RU / HY)
js/main.js        language switcher, service pop-ups, booking form, animations
images/           logo, photos, favicon
```

- **Edit a service description:** `js/content.js` → `items.<key>` in each language.
- **Booking form:** sends the request to WhatsApp (+374 94 238651) or by email — no server needed.
- **Prices:** programs show "On request"; fill `facts.price` in `js/content.js` to display a price.
