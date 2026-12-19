import { handlePreflight, sendJson } from '../../server/auth.js';
import { TIMEZONE, getTaipeiDateString } from '../../server/helpers.js';

export default function handler(req, res) {
  if (handlePreflight(req, res)) return;
  return sendJson(res, 200, {
    ok: true,
    service: 'my-expense-tracker-api',
    timezone: TIMEZONE,
    today: getTaipeiDateString(),
  });
}
