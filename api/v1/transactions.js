import { getFirebaseAdmin } from '../../server/firebaseAdmin.js';
import { handleTransactions } from '../../server/handlers.js';
import { handlePreflight, sendError } from '../../server/auth.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  try {
    const services = getFirebaseAdmin();
    return await handleTransactions(req, res, services);
  } catch (err) {
    return sendError(res, err);
  }
}
