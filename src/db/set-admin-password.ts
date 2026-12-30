import { config } from "../config";
import { closeDb } from "./index";
import { setAdminPassword } from "./seed";

// npm run admin:password — takes the new password from ADMIN_PASSWORD, so it never appears in shell history.
await setAdminPassword(config.adminPassword);
closeDb();
console.info(`Password changed for ${config.adminEmail}`);
