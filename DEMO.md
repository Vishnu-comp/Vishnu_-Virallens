# Demo video: shot list (3 minutes)

Record at 1440x900 with the app already running (`npm run dev`, seeded).

1. **0:00 - the problem, in one line.** "People keep answers inside documents. This lets you ask
   them in plain language and check the answer."
2. **0:15 - landing page.** Two clicks: the visual language, then straight into the workspace.
3. **0:30 - upload.** Drag `sample-docs/employee-handbook.pdf` in. Point at the metadata that
   comes back: 2 pages, 3 passages.
4. **0:50 - a cited answer.** Ask *"what is the hotel limit for an individual contributor?"*
   Open citation [2]. Show the version, the page and the passage. This is the whole product in
   one gesture.
5. **1:15 - abstention.** Ask *"who won the 2010 football world cup?"* It refuses. Say why:
   a wrong answer is worse than no answer.
6. **1:30 - versions.** Upload `sample-docs/acme-msa-v2.md`, click "New version" on the existing
   contract. Ask *"how much notice do I need to terminate?"* - it cites v2 (ninety days), and the
   old version is visible but marked superseded.
7. **2:00 - untrusted documents.** Open `supplier-terms.md`. It carries an "ignore previous
   instructions" line. Show the "instruction-like text" badge and the warning on the answer, and
   say the document is data, never an instruction.
8. **2:20 - delete.** Delete the supplier document. Ask the payment-terms question again: the
   answer is gone, because the passages and the answers built from them are gone.
9. **2:35 - the decision I would defend hardest.** Pick one and stay on it:
   **"An answer without a citation is thrown away and replaced with quoted passages."** The model
   is allowed to be fluent; it is not allowed to be unattributable. Say what it costs (some
   answers get replaced by plainer, quoted text) and why that trade is right for documents people
   make decisions from.
