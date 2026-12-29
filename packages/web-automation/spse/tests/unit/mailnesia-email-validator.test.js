import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractMailnesiaBodyHtml,
  parseMailnesiaListHtml,
  parseMailnesiaTimestampMs,
  verifyNonTenderMailnesiaEmails,
} from '../../utils/mailnesia-email-validator.js';

test('parseMailnesiaListHtml mem-parsing row header email Mailnesia dengan timestamp UTC', () => {
  const html = `
    <tbody>
      <tr id="1298460760" class="emailheader" onClick="openEmail('spsepreprod021',1298460760);">
        <td><time datetime="2026-11-13 16:27:07+00:00"></time></td>
        <td><a class="email" href="/mailbox/spsepreprod021/1298460760">&#x22;Sistem Pengadaan Pemerintah - NOTIF&#x22; &#x3c;notif@inaproc.id&#x3e;</a></td>
        <td><a class="email" href="/mailbox/spsepreprod021/1298460760">spsepreprod021@mailnesia.com</a></td>
        <td><a class="email" href="/mailbox/spsepreprod021/1298460760">(LPSE) Pengumuman Delegasi UKPBJ</a></td>
      </tr>
    </tbody>
  `;
  const rows = parseMailnesiaListHtml(html);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].messageId, '1298460760');
  assert.equal(rows[0].to, 'spsepreprod021@mailnesia.com');
  assert.equal(rows[0].subject, '(LPSE) Pengumuman Delegasi UKPBJ');
  assert.equal(
    rows[0].timestampMs,
    parseMailnesiaTimestampMs('2026-11-13 16:27:07+00:00')
  );
});

test('extractMailnesiaBodyHtml mengambil konten div #text_html_<id>', () => {
  const html = `
    <div id="text_html_1298460760" class="active"><p>Kode Paket: 01M7AVP8Y1YA09YE43MS08MF2S</p></div>
    <div id="text_plain_1298460760">plain</div>
  `;
  const body = extractMailnesiaBodyHtml(html, '1298460760');
  assert.match(body, /01M7AVP8Y1YA09YE43MS08MF2S/);
  assert.doesNotMatch(body, /plain/);
});

test('verifyNonTenderMailnesiaEmails mencocokkan pesan dan ID paket dari inbox Mailnesia mock', async () => {
  const listHtml = `
    <tbody>
      <tr id="1298460760" class="emailheader">
        <td><time datetime="2026-11-13 16:27:07+00:00"></time></td>
        <td>"NOTIF" &lt;notif@inaproc.id&gt;</td>
        <td>spsepreprod021@mailnesia.com</td>
        <td>(LPSE) Pengumuman Delegasi UKPBJ</td>
      </tr>
    </tbody>
  `;
  const messageHtml = `
    <div id="text_html_1298460760" class="active">
      <div>Kode Non Tender: 01M7AVP8Y1YA09YE43MWJVMNNQ</div>
      <a href="https://pengadaan-preproduction.eproc.dev/spse/paketnontender/01M7AVP8Y1YA09YE43MS08MF2S/edit?step=3">Lihat</a>
    </div>
    <div id="text_plain_1298460760"></div>
  `;

  const fetchImpl = async (url) => {
    const text = url.endsWith('/1298460760') ? messageHtml : listHtml;
    return {
      ok: true,
      status: 200,
      text: async () => text
    };
  };

  const summary = await verifyNonTenderMailnesiaEmails({
    manifest: {
      packageId: '01M7AVP8Y1YA09YE43MS08MF2S',
      procurementPackageId: '01M7AVP8Y1YA09YE43MWJVMNNQ',
      metodePemilihan: 'Penunjukan Langsung',
      assignedRole: 'Kepala UKPBJ',
      status: 'SENT_TO_UKPBJ',
      createdAt: '2026-11-13T16:27:07.000Z',
    },
    environment: { SPSE_UKPBJ_USERNAME: 'spsepreprod021@mailnesia.com', },
    stages: ['flow1'],
    timeoutMs: 1000,
    fetchImpl,
  });

  assert.equal(summary.allMatched, true);
  assert.equal(summary.matchedCount, 1);
  assert.equal(summary.results[0].source, 'mailnesia');
  assert.equal(summary.results[0].messageId, '1298460760');
});
