
export default function getCloudinaryAccounts() {
  const accounts = [];

  for (let i = 1; i <= 4; i++) {
    const cloudName = process.env[
      `CLOUDINARY_CLOUD_NAME_${i}`
    ];

    const apiKey = process.env[
      `CLOUDINARY_API_KEY_${i}`
    ];

    const apiSecret = process.env[
      `CLOUDINARY_API_SECRET_${i}`
    ];

    const hasAny = cloudName || apiKey || apiSecret;
    const hasAll = cloudName && apiKey && apiSecret;

    if (hasAny && !hasAll) {
      throw new Error(
        `Incomplete Cloudinary account configuration: ${i}`
      );
    }

    if (hasAll) {
      accounts.push({
        id: `cloudinary-${i}`,
        cloudName,
        apiKey,
        apiSecret
      });
    }
  }

  if (!accounts.length) {
    throw new Error("No Cloudinary accounts configured");
  }

  return accounts;
}

function getRandomCloudinaryAccount() {
  const accounts = getCloudinaryAccounts();

  const selectedIndex = randomInt(accounts.length);

  const account = accounts[selectedIndex];

  // Never log API secret
  console.log("SELECTED CLOUDINARY ACCOUNT:", {
    id: account.id,
    cloudName: account.cloudName
  });

  return account;
}
