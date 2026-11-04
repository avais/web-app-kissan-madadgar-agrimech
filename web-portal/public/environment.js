// environment.js
// This file can be modified on the live production server without rebuilding the application.
(function (window) {
  window.__env = window.__env || {};

  // API url
  //window.__env.apiUrl = 'http://localhost:9089';
  //window.__env.apiUrl = 'http://54.83.167.35/agritrack';
  // Example for production server:
  window.__env.apiUrl = 'https://kissanmadadgar.agrimech.gop.pk';
  // Whether or not to enable debug mode
  window.__env.production = true;
  // Enable Allotment Letter feature
  window.__env.allotmentLetterFeatureEnabled = true;
  // Enable Allotment for Waiting List farmers
  window.__env.allowWaitingListAllotment = true;
}(this));