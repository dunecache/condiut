# Authoring skills (M6)

Skills are Markdown folders discovered from two scopes (project scope wins on name collision):

- global: `~/.conduit/skills/<name>/SKILL.md`
- project: `<project>/skills/<name>/SKILL.md`

`SKILL.md` starts with frontmatter:

```md
---
name: review
description: Reviews code for common defects
---

Full instructions loaded only when the skill is selected.
```

Optional supporting files (`REFERENCE.md`, `examples.md`) resolve relative to the skill folder.
Malformed files are reported by discovery and skipped — discovery never throws.

**Lazy loading contract:** agents see only `name` + `description` in the assembled prompt
(`api.services.skills.summaries()`). The body is loaded exactly once via
`api.services.skills.load(name)` on selection; the M6 gate asserts the pre-selection prompt does
not contain the body text.
