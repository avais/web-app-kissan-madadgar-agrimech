// @ts-ignore
const env = window.__env || window.env || {};

export const environment = {
  production: env.production !== undefined ? env.production : false,
  apiUrl: env.apiUrl || 'https://kissanmadadgar.agrimech.gop.pk',
  //apiUrl: env.apiUrl || 'http://localhost:9089',
  //apiUrl: env.apiUrl || 'http://54.83.167.35/agritrack'
  allotmentLetterFeatureEnabled: env.allotmentLetterFeatureEnabled !== undefined ? env.allotmentLetterFeatureEnabled : true,
  allowWaitingListAllotment: env.allowWaitingListAllotment !== undefined ? env.allowWaitingListAllotment : true
};
