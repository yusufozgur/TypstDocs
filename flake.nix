{
  description = "TypstDocs development environment";

  inputs.nixpkgs.url = "https://channels.nixos.org/nixos-26.11/nixexprs.tar.zst";

  outputs = { nixpkgs, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "aarch64-darwin" ];
    in {
      devShells = nixpkgs.lib.genAttrs systems (system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
        in {
          default = pkgs.mkShell {
            PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH =
              if pkgs.stdenv.hostPlatform.isLinux then "${pkgs.chromium}/bin/chromium" else null;
            packages = with pkgs; [
              nodejs_24
              pnpm
              curl
              typst
            ];
          };
        });
    };
}
