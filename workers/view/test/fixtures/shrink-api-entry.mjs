// spectral-api's real entry with making a photo small turned on (IMAGE_SHRINK in workers/api/src/images.ts, on in the product too),
// for the smoke's photo step. Set explicitly so that this entry stays the "on" case if the product's default is ever changed.
import worker, { ViewResolver } from "../../../api/src/index.ts";
import { IMAGE_SHRINK } from "../../../api/src/images.ts";

export { ViewResolver };

IMAGE_SHRINK.on = true;

export default worker;
