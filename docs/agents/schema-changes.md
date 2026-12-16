# Schema changes

The project has no migrations: the maintainer applies `prisma/schema.prisma` to the database with `prisma db push`. Additive changes (new optional column, new table) are pushed before merging, so the deployed code finds them. Destructive changes are pushed after the deploy, because `db push` drops data immediately and the deployed app may still query what you removed.

## Rollout order for dropping a column or table

An agent's part ends at step 2 (writing the PR). Steps 3 to 7 are the maintainer's; list them in the PR description so the rollout is visible.

1. **Make the data visible.** If the column holds anything worth keeping, add a dry-run script (pattern: `scripts/list-reread-data.ts` with its pure logic in `scripts/lib/reread-listing.ts`) that lists or backs up the affected rows. Once the column is gone from the schema the generated client cannot select it, so the script uses raw SQL.
2. **Remove every use, then the field.** Code stops reading and writing the column, and the field leaves `schema.prisma`, in the same PR.
3. **Run the dry run** against production and keep its output, before anything is dropped.
4. **Merge.**
5. **Wait for the Vercel production deploy to finish.** Until it does, the previous deploy still queries the column, and dropping it first breaks the live app.
6. **`prisma db push`.** Read its data-loss warnings (below) before confirming.
7. **Run backfills** that depend on the new shape, last.

### A backfill that reads the column the same PR drops

If a backfill moves data out of the column being dropped (for example into a new table or column), it must run while the column still exists, so the order above changes. The schema is pushed twice:

1. **Push an intermediate schema:** the PR's additive changes, with the old column still in place.
2. **Run the dry run, then the backfill,** against production.
3. **Merge**, then **wait for the Vercel production deploy to finish.**
4. **Push the final schema,** which drops the column.

As with a plain drop, the agent's part ends at writing the PR; list these steps in its description.

## Reading Prisma's data-loss warnings

`db push` warns only about columns that contain non-null values, and the count it reports is non-null rows, not meaningful rows. Two cases mislead:

- **An all-null column drops without any warning.** No warning means "every value was null", not "nothing is being dropped". Check the dry-run output, not the warning list, to know what is lost.
- **An array column with `@default([])` reports every row as non-null**, because an empty array is not null. A warning about every row of the table usually means "mostly empty arrays". Count the non-empty arrays (the dry run) to know the real data loss.
