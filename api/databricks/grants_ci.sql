-- Unity Catalog grants for the CI service principal (`studiocast-ci`), so
-- `.github/workflows/databricks.yml` can validate, deploy and run the ingest job.
--
-- Substitute ${sp_application_id} with the service principal's Application ID (a UUID, not the
-- display name). USE CATALOG is a catalog-level privilege and fails if granted ON SCHEMA.
--
-- Two grants cannot be expressed as SQL and have to be set in the UI:
--   SQL Warehouses -> 4d93f02c204761f2 -> Permissions -> CAN_USE
--   Experiments -> studiocast-eval (3840440823616297) -> Permissions -> CAN_EDIT
--
-- Parameters expected: ${catalog}, ${schema}, ${volume}, ${sp_application_id}

GRANT USE CATALOG ON CATALOG ${catalog} TO `${sp_application_id}`;

GRANT USE SCHEMA, CREATE TABLE, MODIFY, SELECT
  ON SCHEMA ${catalog}.${schema} TO `${sp_application_id}`;

GRANT READ VOLUME, WRITE VOLUME
  ON VOLUME ${catalog}.${schema}.${volume} TO `${sp_application_id}`;

SHOW GRANTS `${sp_application_id}` ON CATALOG ${catalog};
SHOW GRANTS `${sp_application_id}` ON SCHEMA ${catalog}.${schema};
SHOW GRANTS `${sp_application_id}` ON VOLUME ${catalog}.${schema}.${volume};
