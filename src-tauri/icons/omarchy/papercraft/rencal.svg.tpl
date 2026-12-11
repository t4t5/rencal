<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <title>renCal</title>
  <desc>renCal's logo in the theme's colors: a slanted page in the main color with its calendar marks in the paper color, raised on a shaded slab of the same color.</desc>
  <defs>
    <linearGradient id="main" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="{{ icon_main }}"/>
      <stop offset="1" stop-color="{{ icon_main_end }}"/>
    </linearGradient>
  </defs>
  <g transform="translate(256 256) scale(1.2) translate(-256 -256)">
    <!-- The logo's own drawing, on its 512 unit square. -->
    <g transform="translate(256 256) scale(.74) translate(-256 -253)">
      <!-- The slab the page stands on: the main color, shaded as the logo shades it. -->
      <path d="M440.313 49.5148H83.2102L29.2942 124.444L71.3958 456.95H428.084L482 382.021L440.313 49.5148Z" fill="url(#main)"/>
      <path d="M440.313 49.5148H83.2102L29.2942 124.444L71.3958 456.95H428.084L482 382.021L440.313 49.5148Z" fill="#000" opacity=".25"/>
      <!-- The page. -->
      <path d="M83.2102 49.5147H440.313L482 382.021H125.312L83.2102 49.5147Z" fill="url(#main)"/>
      <!-- Its marks. -->
      <path d="M249.724 107.549L254.861 148.311H189.074L183.918 107.549H249.724ZM416.207 323.986L389.076 107.555H354.236L362.706 175.002L359.354 148.318H324.528L328.627 180.919H363.454L381.418 323.986H416.213H416.207ZM211.288 323.986H277.019L271.888 283.3H206.145L211.288 323.986ZM289.694 148.318H254.861L261.318 199.536H296.139L289.688 148.318H289.694ZM158.372 180.913H193.199L189.074 148.311H154.247L158.372 180.913ZM167.212 250.73L171.337 283.293H206.145L202.027 250.73H167.212ZM300.245 232.119H265.431L271.882 283.293H306.69L300.245 232.119ZM226.504 199.536L230.616 232.119H265.431L261.325 199.536H226.504Z" fill="{{ icon_paper }}"/>
    </g>
  </g>
</svg>
