import { PokjaLoginPage } from './pokja-login.page.js';
import { OapPpLoginPage } from './oap-pp-login.page.js';
import { loadActorConfig } from '../../config/runtime-config.js';
import { readPackageManifest } from '../../utils/package-manifest.js';

/** Shared evaluation UI; actor selection remains explicit and package-scoped. */
export class SelectionOfficerLoginPage extends PokjaLoginPage {
  async login(actor, baseUrl) {
    if (process.env.SPSE_OAP_PP_E2E !== 'true') return super.login(actor, baseUrl);
    const manifest = readPackageManifest(process.env.SPSE_PACKAGE_MANIFEST);
    if (manifest.assignedRole !== 'Pejabat Pengadaan' || manifest.selectionOfficerType !== 'PP') {
      throw new Error('Mode PP hanya dapat digunakan pada paket yang benar-benar disetujui PP.');
    }
    return new OapPpLoginPage(this.page).loginActor(loadActorConfig('procurementOfficer'), baseUrl);
  }
}
