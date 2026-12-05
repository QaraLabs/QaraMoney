import { z } from "zod/mini";

/**
 * Where to go after connecting: the app path the reader asked for, kept in the URL. Only a path inside
 * this app is accepted, so the parameter cannot send anyone to another site.
 */
export const returnToSchema = z.catch(
  z.optional(
    z
      .string()
      .check(
        z.refine(
          (path) => path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/\\"),
        ),
      ),
  ),
  undefined,
);
