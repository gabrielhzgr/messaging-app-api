import passport from "passport";
import errors from "../errors/index.js";

const isAuthenticated = passport.authenticate("jwt", { session: false });

export { isAuthenticated };
