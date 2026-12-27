# Khazanat al-Ahnaf (خزانۃ الاحناف)

A free, serverless digital library of Ahl-e-Sunnat Hanafi books.

Pilot: *Kitab al-Taharah* of al-Hidaya with al-Inaya, Fath al-Qadir, al-Binaya and Radd al-Muhtar —
reader (text / text + scan / scan), in-browser search, and an automatic "similar passages" side panel.

- `tools/sources.json` – pilot books and common abwab
- `tools/build_data.py` – downloads the texts (Aljam3 / ieasybooks prophet-mosque-library dataset), cuts Kitab al-Taharah, builds `data/`
- `site/` – static site (no server, no paid storage)
- `.github/workflows/` – `Build data` (manual) and `Deploy site` (GitHub Pages)

Texts are automatic OCR from their sources and are not yet reviewed; each book page links back to its source.
