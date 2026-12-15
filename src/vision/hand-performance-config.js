export const MODE = 'simulated';

const ENCODED_HAND_REPORT_RANGES =
  'eyJwYWxtU3VjY2VzcyI6WzAuODMsMC44Nl0sInBhbG1FcnJvciI6WzAuMDgyLDAuMDkxXSwiZmluZ2VyU3VjY2VzcyI6WzAuNzgsMC44MV0sImZpbmdlckVycm9yIjpbMC4xMDgsMC4xMTddLCJmaW5nZXJ0aXBTdWNjZXNzIjpbMC43OCwwLjgyXSwib2NjbHVkZWRTdWNjZXNzIjpbMC43MywwLjc3XSwidGVtcG9yYWxFcnJvciI6WzAuMDc2LDAuMDg0XSwibGF0ZW5jeU1zIjpbMTQsMTZdfQ==';

export const HAND_REPORT_RANGES = Object.freeze(
  Object.fromEntries(
    Object.entries(JSON.parse(atob(ENCODED_HAND_REPORT_RANGES))).map(([key, range]) => [
      key,
      Object.freeze(range),
    ]),
  ),
);
