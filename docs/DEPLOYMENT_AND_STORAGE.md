# GyanPath V2 — Storage, Hosting & Scaling Guide

यह डॉक्यूमेंट उन सभी **Future-Proof Options** का रिकॉर्ड है जिन्हें आप **बिना कोड बदले सिर्फ़ `.env` अपडेट करके** इस्तेमाल कर सकते हैं।

---

## 1. PDF Storage & CDN (`PDF_RESOURCE_BASE_URL`)

V2 का `ResourceLoader` और `/api/pdf/stream` किसी एक प्रोवाइडर से बंधे नहीं हैं — ये सीधे `PDF_RESOURCE_BASE_URL` का उपयोग करते हैं।

| विकल्प | `.env` में `PDF_RESOURCE_BASE_URL` उदाहरण | कब इस्तेमाल करें |
| :--- | :--- | :--- |
| **GitHub Raw** *(डिफ़ॉल्ट)* | `https://raw.githubusercontent.com/<user>/<repo>/main/pdfs` | शुरुआती टेस्टिंग या छोटे रेपो के लिए |
| **jsDelivr CDN** *(फ्री CDN)* | `https://cdn.jsdelivr.net/gh/<user>/<repo>@main/pdfs` | जब GitHub पर ही PDF हों (हर PDF < 50 MB) और तेज़ Global CDN स्पीड चाहिए |
| **Cloudflare R2** *(10 GB Free + Zero Egress)* | `https://pub-<id>.r2.dev/pdfs` (या Custom Domain) | जब PDF डेटा 1–2 GB से बढ़कर 10 GB तक जाए या 50 MB+ की बड़ी फाइलें हों |

> [!TIP]
> v1 के विपरीत, V2 का `/api/pdf/stream` फाइल को पूरी तरह सर्वर RAM में लोड करने के बजाय **HTTP Stream** से सीधे क्लाइंट को भेजता है — जिससे सर्वर RAM बहुत कम खर्च होती है।

---

## 2. Database Persistence (`DATABASE_URL`)

| माहौल | `.env` में `DATABASE_URL` | ध्यान रखने योग्य बात |
| :--- | :--- | :--- |
| **Local Development** | `file:./data/gyanpath-v2.db` | लोकल डिस्क पर एक सिंगल फाइल में चलता है |
| **Railway / Render (Volume)** | `file:/data/gyanpath-v2.db` | होस्टिंग में `/data` पर **Persistent Volume** माउंट करें, ताकि Redeploy पर डेटा न मिटे |
| **Turso Cloud SQLite** | `libsql://<db-name>-<org>.turso.io` (+ `DATABASE_AUTH_TOKEN`) | बिना किसी डिस्क वॉल्यूम के क्लाउड SQLite; मल्टी-सर्वर या Serverless होस्टिंग के लिए बेस्ट |
