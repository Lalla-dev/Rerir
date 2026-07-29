# Production Regressions

This directory contains permanent regression tests derived from real production bugs.

## Rules
1. Tests in this directory are **never removed**, even if the prompt is completely rewritten.
2. Every test is automatically included in the evaluation suite.
3. Each test is tagged with the production incident that discovered it.

## Adding a new regression
Create a new JSON file named `PROD_REG_NNN.json` following the schema in the benchmark taxonomy.
