const authService = require('./auth.service');
const catchAsync = require('../../utils/catchAsync');
const apiResponse = require('../../utils/apiResponse');

const REFRESH_COOKIE_NAME = 'refreshToken';
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production', // false in local dev over http, true in prod over https
  sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax', // 'none' needs https; use 'strict' only if API and web share a site
  path: '/api/v1/auth',                            // only sent back to auth routes
  maxAge: 7 * 24 * 60 * 60 * 1000,                  // 7 days — keep in sync with JWT_REFRESH_EXPIRES_IN
};

const register = catchAsync(async (req, res) => {
  const { user } = await authService.register(req.body);
  apiResponse(res, 201, 'Registered successfully', { user });
});

const login = catchAsync(async (req, res) => {
  const { user, accessToken, refreshToken } = await authService.login(req.body);
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, cookieOptions);
  apiResponse(res, 200, 'Login successful', {
    user,
    accessToken,
  });
});

const refresh = catchAsync(async (req, res) => {
  const refreshToken = req.cookies[REFRESH_COOKIE_NAME];
  const { tokens, userDetails } = await authService.refresh(refreshToken);
  res.cookie(REFRESH_COOKIE_NAME, tokens.refreshToken, cookieOptions); // rotate: set the new one back 
  apiResponse(res, 200, 'Token refreshed', { accessToken: tokens.accessToken, userDetails });
});

const logout = catchAsync(async (req, res) => {
  const refreshToken = req.cookies[REFRESH_COOKIE_NAME];
  await authService.logout(req.user.id, refreshToken);
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
  apiResponse(res, 200, 'Logged out successfully');
});


const createPlayer = catchAsync(async (req, res) => {
  const { name, email } = req.body;

  // return apiResponse(
  //   res,
  //   201,
  //   'Player created successfully',
  //   {name, email,info:req.user._id}
  // );
  const player = await authService.createPlayer({
    name,
    email,
    forPlayer:req.user?._id || req.user?._id,
  });

  return apiResponse(
    res,
    201,
    'Player created successfully',
    player
  );
});

module.exports = { register, login, refresh, logout, createPlayer };