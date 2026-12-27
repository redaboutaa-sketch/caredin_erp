// Runs the stand-in platform on a local port, for trying the collection and
// the payment reports by hand:  npm run fake-platform
import { startFakePlatform } from "../fake-platform/server";

startFakePlatform(Number(process.env.PORT ?? 4010)).then((f) => {
  console.log(`Stand-in platform (fictitious data) on ${f.url}`);
  console.log(`CAREDIN_API_URL=${f.url}`);
  console.log(`CAREDIN_API_KEY=${f.writeKey}   (read and payment scopes; made up at each start)`);
});
