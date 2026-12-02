import { z } from "zod";

/**
 * Where to go after connecting or unlocking: the app path the reader asked for, kept in the URL. Only a path inside
 * this app is accepted, so the parameter cannot send anyone to another site.
 */
export const returnToSchema = z
  .string()
  .refine((path) => path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/\\"))
  .optional()
  .catch(undefined);
