import { Config } from "@remotion/cli/config";

// Plan B 16GB-RAM Anti-Paging Profile (caps OffthreadVideo cache to 384MB to prevent SSD swap thrashing)
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
Config.setChromiumOpenGlRenderer("angle");
Config.setOffthreadVideoCacheSizeInBytes(384 * 1024 * 1024);
