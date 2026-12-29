cmake_minimum_required(VERSION 3.24)
project(Toolfold VERSION 1.6.1 LANGUAGES CXX RC)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
# Static runtime: the app is one exe with nothing else to install.
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

set(UPDATE_REPO "developer-void117/Toolfold" CACHE STRING "GitHub repository checked for updates")
set(UPDATE_ASSET "Toolfold.exe" CACHE STRING "Release file downloaded by the updater")
set(APP_ID "Toolfold" CACHE STRING "Name for the exe, data folder and shortcuts; change it to test beside an installed copy")
set(OLD_ID "Docshift" CACHE STRING "Earlier name of the app; an installed copy under it is moved over")
set(UPDATE_TEST_PORT "" CACHE STRING "For tests only: ask http://127.0.0.1:port instead of GitHub")
set(APP_VERSION "${PROJECT_VERSION}" CACHE STRING "Version shown and compared with the newest release")

include(FetchContent)
FetchContent_Declare(webview2
  URL https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/1.0.4443.33
  URL_HASH SHA256=a570cb0767db31c525040c4f889aa32cedbd71ff92d5fc2e0e98b85f9530d44b
  DOWNLOAD_NAME webview2.zip)
FetchContent_MakeAvailable(webview2)

# The website itself goes inside the exe, so both always have the same tools.
get_filename_component(WEB "${CMAKE_CURRENT_SOURCE_DIR}/.." ABSOLUTE)
file(GLOB_RECURSE WEB_FILES CONFIGURE_DEPENDS
  "${WEB}/index.html" "${WEB}/style.css" "${WEB}/icon.svg" "${WEB}/fonts/*" "${WEB}/js/*" "${WEB}/vendor/*")
set(rc "")
set(table "")
set(id 1000)
foreach(file IN LISTS WEB_FILES)
  file(RELATIVE_PATH name "${WEB}" "${file}")
  string(APPEND rc "${id} RCDATA \"${file}\"\n")
  string(APPEND table "    {L\"/${name}\", ${id}},\n")
  math(EXPR id "${id} + 1")
endforeach()
file(CONFIGURE OUTPUT web.rc CONTENT "${rc}" @ONLY)
file(CONFIGURE OUTPUT web_files.inc CONTENT "${table}" @ONLY)

add_executable(Toolfold WIN32 src/main.cpp src/window.cpp src/install.cpp src/json.cpp src/log.cpp src/updater.cpp
  res/app.rc "${CMAKE_CURRENT_BINARY_DIR}/web.rc")
set_target_properties(Toolfold PROPERTIES OUTPUT_NAME "${APP_ID}")
set_source_files_properties(res/app.rc PROPERTIES OBJECT_DEPENDS
  "${CMAKE_CURRENT_SOURCE_DIR}/res/app.ico;${CMAKE_CURRENT_SOURCE_DIR}/res/app.manifest")
set_source_files_properties("${CMAKE_CURRENT_BINARY_DIR}/web.rc" PROPERTIES OBJECT_DEPENDS "${WEB_FILES}")
target_include_directories(Toolfold PRIVATE "${CMAKE_CURRENT_BINARY_DIR}")
target_include_directories(Toolfold SYSTEM PRIVATE "${webview2_SOURCE_DIR}/build/native/include")
target_compile_definitions(Toolfold PRIVATE
  UNICODE _UNICODE NOMINMAX WIN32_LEAN_AND_MEAN WINVER=0x0A00 _WIN32_WINNT=0x0A00
  $<$<COMPILE_LANGUAGE:CXX>:APP_VERSION=L"${APP_VERSION}">
  $<$<COMPILE_LANGUAGE:CXX>:APP_ID=L"${APP_ID}">
  $<$<COMPILE_LANGUAGE:CXX>:OLD_ID=L"${OLD_ID}">
  $<$<COMPILE_LANGUAGE:CXX>:UPDATE_REPO=L"${UPDATE_REPO}">
  $<$<COMPILE_LANGUAGE:CXX>:UPDATE_ASSET=L"${UPDATE_ASSET}">
  $<$<AND:$<COMPILE_LANGUAGE:CXX>,$<BOOL:${UPDATE_TEST_PORT}>>:UPDATE_TEST_PORT=${UPDATE_TEST_PORT}>
  $<$<COMPILE_LANGUAGE:RC>:APP_VERSION_COMMAS=${PROJECT_VERSION_MAJOR},${PROJECT_VERSION_MINOR},${PROJECT_VERSION_PATCH}>)
target_compile_options(Toolfold PRIVATE $<$<COMPILE_LANGUAGE:CXX>:/W4 /WX /permissive- /utf-8 /EHsc>)
target_link_options(Toolfold PRIVATE /MANIFEST:NO $<$<CONFIG:Release>:/OPT:REF /OPT:ICF /INCREMENTAL:NO>)
target_link_libraries(Toolfold PRIVATE user32 gdi32 shell32 ole32 oleaut32 advapi32 comctl32 dwmapi shlwapi bcrypt winhttp version
  "${webview2_SOURCE_DIR}/build/native/x64/WebView2LoaderStatic.lib")
