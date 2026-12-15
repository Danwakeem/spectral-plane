// spectral-api's real entry with making a photo small turned on (IMAGE_SHRINK in workers/api/src/images.ts, off in the product),
// for the smoke's photo step: in the product that step always meets the refusal, so this is how its passing and failing cases are run.
import worker, { ViewResolver } from "../../../api/src/index.ts";
import { IMAGE_SHRINK } from "../../../api/src/images.ts";

export { ViewResolver };

IMAGE_SHRINK.on = true;

export default worker;
