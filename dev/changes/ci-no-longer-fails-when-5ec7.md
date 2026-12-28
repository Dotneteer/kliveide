---
type: internal
---

CI no longer fails when GitHub's raw file server is briefly unavailable: the TEC-1G's MON3 image for the tests is cached, and its download is tried again after a passing error.
