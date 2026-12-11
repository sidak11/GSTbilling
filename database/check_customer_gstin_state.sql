-- ============================================================================
-- Check existing customers whose GSTIN state prefix (first 2 digits) does not
-- match their stored state_code (run against gst_billing).
-- ============================================================================

USE gst_billing;

SELECT id,
       name,
       company_name,
       gstin,
       LEFT(gstin, 2) AS gstin_state_code,
       state_code,
       state
  FROM customers
 WHERE gstin IS NOT NULL
   AND gstin <> ''
   AND LEFT(gstin, 2) <> state_code
 ORDER BY id ASC;
