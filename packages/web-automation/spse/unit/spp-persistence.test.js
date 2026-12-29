import assert from 'node:assert/strict';
import test from 'node:test';
import { SppPage } from '../pom/paket/spp.page.js';

const data = {
  sppNumber: 'QA/SPP/66836962/X/2026',
  sppDate: '21-10-2026',
  receivedDate: '21-10-2026',
  completionTime: '30',
  completionDate: '20-11-2026',
  shippingAddress: 'Purworejo',
  city: 'Purworejo',
};

test('SPMK may omit shipping address; SPP and all remaining fields stay mandatory', async () => {
  const page = new SppPage({});
  const fields = {
    ...data,
    shippingAddress: ''
  };
  let documentType = 'SPMK';
  page.inspect = async () => ({
    documentType,
    fields,
    renderedFields: Object.keys(data).filter(key => key !== 'shippingAddress')
  });
  assert.equal((await page.validatePersisted(data)).persisted, true);
  documentType = 'SPP';
  await assert.rejects(page.validatePersisted(data), /Alamat pengiriman/);
  documentType = 'SPMK';
  fields.sppNumber = '';
  await assert.rejects(page.validatePersisted(data), /Nomor SPP/);
});
