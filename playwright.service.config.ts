import { defineConfig } from '@playwright/test';
import { createAzurePlaywrightConfig, ServiceOS } from '@azure/playwright';
import { DefaultAzureCredential } from '@azure/identity';
import config from './playwright.config';
import reportingLabs from './reporting-labs.config';

/* Learn more about service configuration at https://aka.ms/pww/docs/config */
export default defineConfig(
  config,
  createAzurePlaywrightConfig(config, {
    exposeNetwork: '<loopback>',
    connectTimeout: 3 * 60 * 1000, // 3 minutes
    os: ServiceOS.LINUX,
    credential: new DefaultAzureCredential(),
  }),
  {
    /*
    Enable Playwright Workspaces Reporter:
    Uncomment the reporter section below to upload test results and reports to Playwright Workspaces.

    Note: The HTML reporter must be included before Playwright Workspaces Reporter.
    This configuration will replace any existing reporter settings from your base config.
    If you're already using other reporters, add them to this array.
    */
    reporter: [
     ["html", { open: "never", outputFolder: "azure-report" }],
     // blob = raw per-shard result data. A finished HTML report can't be merged, but blob
     // can: the merge-reports job in the workflow combines all 4 shards' blobs into ONE report.
     ["blob", { outputDir: "blob-report" }],
     ["@azure/playwright/reporter", {
    runName: `Run - ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} - Workers: ${process.env.WORKERS || '1'}`,
    }],
    // This array replaces the base config's reporters, so reporting-labs must be added here too.
     // Each shard writes its own reporting-labs/ folder; the merge-reports job combines them.
     ["reporting-labs", reportingLabs],
     ],
  }
)

