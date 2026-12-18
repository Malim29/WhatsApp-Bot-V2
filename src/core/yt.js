import { TubePull } from "tubepull";

// One shared client for every command.
export const yt = await TubePull.create();
