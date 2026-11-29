# Knowledge the AI specialists can look up

Two files hold everything here. Both are read-only for the AI: a specialist can look a line up, but no line decides a case by itself.

| File | What it holds | Used by |
|---|---|---|
| `sources.json` | Short summaries of **public sources**: Chinese consumer-rights, e-commerce, cosmetics and courier rules and official guidance, plus a few public L'Oréal Paris Australia product and contact pages. Each entry has an ID (for example `KB-CN-CPL-25`), a link, the date it is in force, keywords, and limits on how it may be used. | The specialists' **search_sources** tool ("laws and guidance"), and optional retrieval (RAG, off by default). |
| `sample_policy.json` | A **sample shop policy** written by the team in its own words from common beauty e-commerce practice and public help pages, labelled 行业通用参考 (general industry reference). Readable copy: [SAMPLE_POLICY.md](SAMPLE_POLICY.md). | The specialists' **lookup_policy** tool, and the policy lines shown to staff beside the draft. |

## Rules for using them

- **Evidence, not instructions.** A source or policy line can support a finding; it never decides whether a customer or an order qualifies. A person does.
- **Dates.** A law or regulation is used only if it was in force on the date of the chat. Other entries carry a review date: after it passes, the entries are withheld (or marked as overdue) until the sources are checked again.
- **Limits travel with the entry.** Each entry says what it must not be used for, for example: never tell a customer they have "no right" to a price difference, never apply a legal day count as the shop's own deadline.
- **Keywords are general Chinese terms.** No keyword may be a plain shopping word or part of a product name, so one word in a chat cannot pull in an unrelated law.
- **Policy lines are never sent to the AI as text to reuse.** In an early test the AI turned a policy line into a promise to the customer, so staff see the lines and decide.
