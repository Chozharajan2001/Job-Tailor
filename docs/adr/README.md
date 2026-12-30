# Architecture Decision Records

One decision per file, numbered by merge order. Add an ADR when a choice
is expensive to reverse or explains a non-obvious structure; link it from
the design doc it affects. Status: Accepted means built as described.

| ADR                               | Decision                                                   |
| --------------------------------- | ---------------------------------------------------------- |
| [0001](0001-two-job-universes.md) | Two job universes: per-user `Job` vs global `CanonicalJob` |
| [0002](0002-two-resume-types.md)  | Two resume types: master/profile vs job-specific tailored  |

Template: Context / Decision / Consequences. Keep them short - the
design docs hold the detail, ADRs hold the why.
