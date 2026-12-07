import { Router } from "express";
import * as authModule from "../modules/auth-module";
import { refreshTokenFn, verifyAccess } from "../modules/jwt-module";

export const router = Router();

/*Authenticate user data*/
router.post("/login", authModule.logInUser);
//Log out user by removing tokens from cookies and redis
router.post("/logout", authModule.logOutUser);

/* Sigh up new user. */
router.post("/signup", authModule.signUpNewUser);
/* Resend email confirmation. */
router.post("/resend", authModule.resendEmailConfirm);
/* Tocken refresh. */
router.get("/refresh", refreshTokenFn);

router.get("/userData", verifyAccess, authModule.getUserData);
/* Update user data. */
router.post("/update", verifyAccess, authModule.updateUserData);

//PASSWORD RESET:Creating new password
router.post("/init_set_new_password", authModule.iniResetPassword);
router.post("/set_new_password", authModule.setNewPassword);

//EMAIL
/*Confirm user email*/
router.post("/email/confirm", authModule.confirmEmailAddress);

//VALIDATORS
/* GET check if userId is unique. */
router.get("/checkId", authModule.checkUserIdUnique);

/* GET check if email is unique. */
router.get("/checkEmail", authModule.checkEmailUnique);
