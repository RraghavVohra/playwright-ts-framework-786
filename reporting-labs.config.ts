import type { ReportingLabsOptions } from 'reporting-labs';

const reportingLabs: ReportingLabsOptions = {
  // Title shown in the report header
  title: 'SalesPanda – Playwright Report',

  // PDF generation needs a local Chrome. CI runners have no local browser
  // (tests run on Azure cloud browsers), so PDF is OFF in CI and ON locally.
  pdf: !process.env.CI,

  // Auto-opens the report after a local run if any test fails. Never opens in CI.
  open: 'on-failure',
};

export default reportingLabs;