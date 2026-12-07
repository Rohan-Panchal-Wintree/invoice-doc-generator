KLAIDDO CORRECTION

1. Replace server/templates/klaiddo/ with this klaiddo/ folder.
2. Invoice page uses fixed A4-sized artwork; the email is copied byte-for-byte from your uploaded original klaiddo.zip (no logo added).
3. CRITICAL: When generating PDF, do not rely on PDF scale below 1 for a fixed-background A4 invoice: it shrinks the background and leaves empty strips. Use scale: 1 with A4, margin 0 and preferCSSPageSize: false.
4. If multiple pages occur, adjust print CSS of the specific website, not global PDF scaling.
5. No edits to fields.json or website.json.
