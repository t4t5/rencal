{
  description = "renCal - A modern open-source calendar app";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    caldir = {
      url = "github:t4t5/caldir/v0.14.13";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = { self, nixpkgs, caldir }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" ];
      forAllSystems = f:
        nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
      tools = builtins.fromJSON (builtins.readFile ./app/nsh-tools.json);
      # NSH generates a second Cargo workspace when it packages the app.
      # Vendor the union so both workspaces resolve in the offline builder.
      extraCrates = builtins.fromJSON (builtins.readFile ./app/packaging/linux/runner-deps.json);
      registryEntry = row: ''
        [[package]]
        name = "${builtins.elemAt row 0}"
        version = "${builtins.elemAt row 1}"
        checksum = "${builtins.elemAt row 2}"
        source = "registry+https://github.com/rust-lang/crates.io-index"
      '';
    in
    {
      packages = forAllSystems (pkgs:
        let
          system = pkgs.stdenv.hostPlatform.system;
          target = if system == "aarch64-linux" then "linux-arm64" else "linux-x86_64";
          nsh = pkgs.stdenv.mkDerivation {
            pname = "nsh";
            inherit (tools) version;
            src = pkgs.fetchurl {
              url = "https://github.com/longbridge/nsh/releases/download/v${tools.version}/nsh-${target}.tar.gz";
              sha256 = tools.${target};
            };
            nativeBuildInputs = [ pkgs.autoPatchelfHook ];
            buildInputs = [ pkgs.stdenv.cc.cc.lib pkgs.gtk4 ];
            installPhase = ''
              mkdir -p $out/bin
              cp bin/nsh $out/bin/
            '';
          };
          rencal = pkgs.stdenv.mkDerivation (finalAttrs: {
            pname = "rencal";
            version = (builtins.fromJSON (builtins.readFile ./app/nsh.json)).version;
            src = pkgs.lib.fileset.toSource {
              root = ./.;
              fileset = pkgs.lib.fileset.unions [
                ./app ./skills ./packages/sdk ./LICENSE
                ./package.json ./pnpm-lock.yaml ./pnpm-workspace.yaml
              ];
            };

            pnpmDeps = pkgs.fetchPnpmDeps {
              inherit (finalAttrs) pname version src;
              hash = "sha256-2YCOVDFgPkeb0mX6TuuXKm2TqeHpY90dnwnvcRr6ILU=";
              fetcherVersion = 4;
            };
            cargoDeps = pkgs.rustPlatform.importCargoLock {
              lockFileContents = builtins.readFile ./app/native/Cargo.lock
                + pkgs.lib.concatMapStrings registryEntry extraCrates;
            };

            nativeBuildInputs = with pkgs; [
              nsh cargo rustc pkg-config nodejs_26 pnpm pnpmConfigHook wrapGAppsHook4
            ];
            buildInputs = with pkgs; [ gtk4 openssl ];
            CARGO_NET_OFFLINE = "true";
            RENCAL_VERSION = finalAttrs.version;
            buildPhase = ''
              runHook preBuild
              # QuickJS copies its C sources with their permissions and patches
              # the copies. Give it writable inputs outside the Nix store.
              mkdir -p .cargo vendor
              ln -s "$cargoDeps"/* vendor/
              for crate in "$cargoDeps"/quickjs-jit-sys-*; do
                unlink "vendor/$(basename "$crate")"
                cp -rL "$crate" vendor/
              done
              chmod -R u+w vendor/quickjs-jit-sys-*
              cat > .cargo/config.toml <<EOF
              [source.crates-io]
              replace-with = "vendor"
              [source.vendor]
              directory = "$PWD/vendor"
              EOF
              cd app
              nsh package --target linux -v --icon packaging/icons/256x256.png --out target/linux/nsh
              cargo build --locked --release --manifest-path native/Cargo.toml --target-dir target \
                --workspace --bin rencal --bin rencal-notifierd
              runHook postBuild
            '';

            installPhase = ''
              runHook preInstall
              mkdir -p native/providers
              cp ${caldir.packages.${system}.caldir}/bin/caldir-provider-* native/providers/
              bash packaging/linux/install.sh "$out"
              install -m755 target/release/rencal-notifierd "$out/bin/"
              service="$out/lib/systemd/user/rencal-notifierd.service"
              install -Dm644 native/crates/notifierd/rencal-notifierd.service "$service"
              substituteInPlace "$service" --replace-fail /usr/bin/rencal-notifierd "$out/bin/rencal-notifierd"
              sed -i "/^\\[Service\\]/a Environment=RENCAL_NOTIFIER_ICON=$out/share/icons/hicolor/128x128/apps/rencal.png" "$service"
              runHook postInstall
            '';

            preFixup = ''
              gappsWrapperArgs+=(--prefix PATH : ${pkgs.lib.makeBinPath [ pkgs.libnotify pkgs.xdg-utils ]})
            '';
            meta = with pkgs.lib; {
              description = "A modern open-source calendar app";
              homepage = "https://github.com/t4t5/rencal";
              license = licenses.mit;
              platforms = systems;
              mainProgram = "rencal";
            };
          });
        in
        {
          default = rencal;
          inherit rencal nsh;
        });

      apps = forAllSystems (pkgs: {
        default = {
          type = "app";
          program = "${self.packages.${pkgs.stdenv.hostPlatform.system}.rencal}/bin/rencal";
        };
      });

      devShells = forAllSystems (pkgs: {
        default = pkgs.mkShell {
          inputsFrom = [ self.packages.${pkgs.stdenv.hostPlatform.system}.rencal ];
          packages = with pkgs; [
            clippy rustfmt rust-analyzer just python3 jq librsvg libnotify
            libarchive desktop-file-utils bubblewrap
          ];
        };
      });

      overlays.default = final: prev: {
        rencal = self.packages.${prev.stdenv.hostPlatform.system}.rencal;
      };
    };
}
