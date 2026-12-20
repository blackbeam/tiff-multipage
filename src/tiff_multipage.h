#ifndef TIFF_MULTIPAGE_H
#define TIFF_MULTIPAGE_H

#include <string>
#include <vector>

// Returns an empty string on success and a diagnostic message on failure.
std::string JoinTiff(const std::string& output,
                     const std::vector<std::string>& input);

#endif
